import KitchenOrderTicket from "../models/KitchenOrderTicket.js";
import RestaurantTableWaiterAssignment from "../models/RestaurantTableWaiterAssignment.js";
import OperationalSettings from "../models/OperationalSettings.js";
import { createNotification } from "./notification.service.js";
import { findActiveUsersWithPermission } from "./permission.service.js";
import logger from "../config/logger.js";

export const DEFAULT_KITCHEN_TIMING = Object.freeze({ acknowledgmentTargetMinutes: 5, preparationTargetMinutes: 30, collectionTargetMinutes: 5, escalationRepeatMinutes: 30, defaultEstimateMinutes: 30 });

const settingValue = (value, fallback) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= 1440 ? number : fallback;
};

export const readKitchenTimingSettings = async ({ session = null } = {}) => {
  const query = OperationalSettings.findOne().select("kitchenAcknowledgmentTargetMinutes kitchenPreparationTargetMinutes kitchenCollectionTargetMinutes kitchenEscalationRepeatMinutes kitchenDefaultEstimateMinutes");
  if (session) query.session(session);
  const settings = await query.lean();
  return {
    acknowledgmentTargetMinutes: settingValue(settings?.kitchenAcknowledgmentTargetMinutes, DEFAULT_KITCHEN_TIMING.acknowledgmentTargetMinutes),
    preparationTargetMinutes: settingValue(settings?.kitchenPreparationTargetMinutes, DEFAULT_KITCHEN_TIMING.preparationTargetMinutes),
    collectionTargetMinutes: settingValue(settings?.kitchenCollectionTargetMinutes, DEFAULT_KITCHEN_TIMING.collectionTargetMinutes),
    escalationRepeatMinutes: settingValue(settings?.kitchenEscalationRepeatMinutes, DEFAULT_KITCHEN_TIMING.escalationRepeatMinutes),
    defaultEstimateMinutes: settingValue(settings?.kitchenDefaultEstimateMinutes, DEFAULT_KITCHEN_TIMING.defaultEstimateMinutes),
  };
};

const overdueMinutes = (dueAt, now) => Math.max(1, Math.floor((now.getTime() - new Date(dueAt).getTime()) / 60000));
const loadTicket = (id) => KitchenOrderTicket.findById(id).populate("table", "tableNumber").populate("assignedChef", "firstName lastName").lean();
const managerRecipients = () => findActiveUsersWithPermission("kitchen:kots:reassign");

const notifyEscalation = async ({ ticket, kind, level, now, users }) => {
  const acknowledgment = kind === "ACKNOWLEDGMENT";
  const dueAt = acknowledgment ? ticket.acknowledgmentDueAt : ticket.preparationDueAt;
  const eventId = acknowledgment ? ticket.acknowledgmentEscalationEventId : ticket.preparationEscalationEventId;
  const type = acknowledgment ? "KITCHEN_ACKNOWLEDGMENT_OVERDUE" : "KITCHEN_PREPARATION_OVERDUE";
  const title = acknowledgment ? "Kitchen order awaiting acceptance" : "Kitchen order preparation overdue";
  const chef = ticket.assignedChef ? `${ticket.assignedChef.firstName || ""} ${ticket.assignedChef.lastName || ""}`.trim() : "Unassigned";
  const table = ticket.table?.tableNumber || "Unknown table";
  const message = acknowledgment
    ? `${ticket.kotNumber} for ${table} has been unaccepted for ${overdueMinutes(dueAt, now)} minute(s).`
    : `${ticket.kotNumber} for ${table} has been in ${ticket.status} beyond its preparation target by ${overdueMinutes(dueAt, now)} minute(s). Responsible chef: ${chef}.`;
  for (const user of users) {
    try {
      await createNotification({ recipient: user._id, type, title, message, resourceType: "KitchenOrderTicket", resourceId: ticket._id, eventId, deduplicationKey: eventId });
    } catch (error) {
      logger.warn({ err: error, kotId: ticket._id, recipient: user._id, escalationType: kind, escalationLevel: level }, "Kitchen delay notification failed");
    }
  }
};

const claimEscalation = async ({ ticket, kind, now, repeatMinutes }) => {
  const acknowledgment = kind === "ACKNOWLEDGMENT";
  const lastField = acknowledgment ? "lastAcknowledgmentEscalatedAt" : "lastPreparationEscalatedAt";
  const levelField = acknowledgment ? "acknowledgmentEscalationLevel" : "preparationEscalationLevel";
  const eventField = acknowledgment ? "acknowledgmentEscalationEventId" : "preparationEscalationEventId";
  const dueField = acknowledgment ? "acknowledgmentDueAt" : "preparationDueAt";
  const overdueField = acknowledgment ? "acknowledgmentOverdueAt" : "preparationOverdueAt";
  const cutoff = new Date(now.getTime() - repeatMinutes * 60000);
  if (ticket[lastField] && new Date(ticket[lastField]) > cutoff) return null;
  const nextLevel = Number(ticket[levelField] || 0) + 1;
  const eventId = `kot-delay:${ticket._id}:${kind.toLowerCase()}:${nextLevel}`;
  const update = { $set: { [lastField]: now, [eventField]: eventId }, $inc: { [levelField]: 1 } };
  if (!ticket[overdueField]) update.$set[overdueField] = now;
  const statusFilter = acknowledgment ? { status: "PENDING", assignedChef: null } : { status: { $in: ["PREPARING", "COOKING"] } };
  const claimed = await KitchenOrderTicket.findOneAndUpdate(
    { _id: ticket._id, ...statusFilter, [dueField]: { $ne: null, $lte: now }, $or: [{ [lastField]: null }, { [lastField]: { $lte: cutoff } }] },
    update,
    { new: true },
  );
  return claimed ? { claimed, eventId, level: nextLevel } : null;
};

const monitorKind = async ({ kind, now, limit, timing, users }) => {
  const acknowledgment = kind === "ACKNOWLEDGMENT";
  const query = acknowledgment
    ? { status: "PENDING", assignedChef: null, acknowledgmentDueAt: { $ne: null, $lte: now } }
    : { status: { $in: ["PREPARING", "COOKING"] }, preparationDueAt: { $ne: null, $lte: now } };
  const projection = acknowledgment
    ? "_id status assignedChef acknowledgmentDueAt acknowledgmentOverdueAt acknowledgmentEscalationLevel lastAcknowledgmentEscalatedAt acknowledgmentEscalationEventId"
    : "_id status assignedChef preparationDueAt preparationOverdueAt preparationEscalationLevel lastPreparationEscalatedAt preparationEscalationEventId";
  const tickets = await KitchenOrderTicket.find(query).select(projection).sort({ [acknowledgment ? "acknowledgmentDueAt" : "preparationDueAt"]: 1, _id: 1 }).limit(limit).lean();
  let escalated = 0;
  for (const ticket of tickets) {
    const result = await claimEscalation({ ticket, kind, now, repeatMinutes: timing.escalationRepeatMinutes });
    if (!result) continue;
    const loaded = await loadTicket(result.claimed._id);
    if (loaded) {
      if (acknowledgment) loaded.acknowledgmentDueAt = ticket.acknowledgmentDueAt, loaded.acknowledgmentEscalationEventId = result.eventId;
      else loaded.preparationDueAt = ticket.preparationDueAt, loaded.preparationEscalationEventId = result.eventId;
      await notifyEscalation({ ticket: loaded, kind, level: result.level, now, users });
    }
    escalated += 1;
  }
  return { scanned: tickets.length, escalated };
};

const monitorEstimatedCompletions = async ({ now, limit, timing, users }) => {
  const candidates = await KitchenOrderTicket.find({ status: { $in: ["PENDING", "PREPARING", "COOKING"] }, assignedChef: { $ne: null }, estimatedCompletionAt: { $ne: null, $lte: now } })
    .select("_id status assignedChef estimatedCompletionAt estimateOverdueAt estimateEscalationLevel lastEstimateEscalatedAt estimateEscalationEventId")
    .sort({ estimatedCompletionAt: 1, _id: 1 }).limit(limit).lean();
  const cutoff = new Date(now.getTime() - timing.escalationRepeatMinutes * 60000);
  let escalated = 0;
  for (const ticket of candidates) {
    const nextLevel = Number(ticket.estimateEscalationLevel || 0) + 1;
    const eventId = `kot-estimate:${ticket._id}:${nextLevel}`;
    if (ticket.lastEstimateEscalatedAt && new Date(ticket.lastEstimateEscalatedAt) > cutoff) continue;
    const claimed = await KitchenOrderTicket.findOneAndUpdate(
      { _id: ticket._id, status: { $in: ["PENDING", "PREPARING", "COOKING"] }, estimatedCompletionAt: { $ne: null, $lte: now }, $or: [{ lastEstimateEscalatedAt: null }, { lastEstimateEscalatedAt: { $lte: cutoff } }] },
      { $set: { lastEstimateEscalatedAt: now, estimateEscalationEventId: eventId, ...(ticket.estimateOverdueAt ? {} : { estimateOverdueAt: now }) }, $inc: { estimateEscalationLevel: 1 } },
      { new: true },
    );
    if (!claimed) continue;
    const loaded = await loadTicket(claimed._id);
    if (loaded) {
      const chef = loaded.assignedChef ? `${loaded.assignedChef.firstName || ""} ${loaded.assignedChef.lastName || ""}`.trim() : "Unassigned";
      const table = loaded.table?.tableNumber || "Unknown table";
      const message = `${loaded.kotNumber} for Table ${table} exceeded its customer estimate by ${overdueMinutes(claimed.estimatedCompletionAt, now)} minute(s). Current status: ${loaded.status}. Responsible chef: ${chef}.`;
      for (const user of users) {
        try { await createNotification({ recipient: user._id, type: "KITCHEN_ESTIMATED_WAIT_OVERDUE", title: "Kitchen estimated wait exceeded", message, resourceType: "KitchenOrderTicket", resourceId: loaded._id, eventId, deduplicationKey: eventId }); }
        catch (error) { logger.warn({ err: error, kotId: loaded._id, recipient: user._id, escalationType: "ESTIMATED_WAIT" }, "Kitchen estimate notification failed"); }
      }
    }
    escalated += 1;
  }
  return { scanned: candidates.length, escalated };
};

export const monitorKitchenDelays = async ({ now = new Date(), limit = 100 } = {}) => {
  const timing = await readKitchenTimingSettings();
  const users = await findActiveUsersWithPermission("kitchen:kots:reassign");
  if (!users.length) return { scanned: 0, escalated: 0 };
  const acknowledgment = await monitorKind({ kind: "ACKNOWLEDGMENT", now, limit, timing, users });
  const preparation = await monitorKind({ kind: "PREPARATION", now, limit, timing, users });
  const estimate = await monitorEstimatedCompletions({ now, limit, timing, users });
  return { scanned: acknowledgment.scanned + preparation.scanned + estimate.scanned, escalated: acknowledgment.escalated + preparation.escalated + estimate.escalated };
};

const notifyCollection = async ({ ticket, assignment, managers, now, level }) => {
  const waiter = assignment?.waiter;
  const recipients = level === 1 && waiter ? [waiter] : managers;
  const eventId = `kot-collection:${ticket._id}:${waiter ? (level === 1 ? "waiter" : "manager") : "manager"}:${level}`;
  const waiterName = waiter ? `${waiter.firstName || ""} ${waiter.lastName || ""}`.trim() : "Unassigned";
  const table = ticket.table?.tableNumber || "Unknown table";
  const message = `${ticket.kotNumber} for Table ${table} has been READY for ${overdueMinutes(ticket.collectionDueAt, now)} minute(s) beyond its collection target. Assigned waiter: ${waiterName}. Please collect and serve it.`;
  for (const recipient of recipients) {
    try {
      await createNotification({ recipient: recipient._id, type: "RESTAURANT_KOT_COLLECTION_OVERDUE", title: "Ready order awaiting collection", message, resourceType: "KitchenOrderTicket", resourceId: ticket._id, eventId, deduplicationKey: eventId });
    } catch (error) {
      logger.warn({ err: error, kotId: ticket._id, recipient: recipient._id, escalationLevel: level }, "Kitchen collection notification failed");
    }
  }
};

export const monitorKitchenCollections = async ({ now = new Date(), limit = 100 } = {}) => {
  const timing = await readKitchenTimingSettings();
  const managers = await managerRecipients();
  const candidates = await KitchenOrderTicket.find({ status: "READY", collectionDueAt: { $ne: null, $lte: now } })
    .select("_id status table collectionDueAt collectionOverdueAt collectionEscalationLevel lastCollectionEscalatedAt collectionEscalationEventId")
    .sort({ collectionDueAt: 1, _id: 1 }).limit(limit).lean();
  let escalated = 0;
  for (const ticket of candidates) {
    const cutoff = new Date(now.getTime() - timing.escalationRepeatMinutes * 60000);
    if (ticket.lastCollectionEscalatedAt && new Date(ticket.lastCollectionEscalatedAt) > cutoff) continue;
    const assignment = await RestaurantTableWaiterAssignment.findOne({ table: ticket.table, active: true })
      .populate({ path: "waiter", select: "firstName lastName status", match: { status: "ACTIVE" } }).lean();
    const nextLevel = Number(ticket.collectionEscalationLevel || 0) + 1;
    const claimed = await KitchenOrderTicket.findOneAndUpdate(
      { _id: ticket._id, status: "READY", collectionDueAt: { $ne: null, $lte: now }, $or: [{ lastCollectionEscalatedAt: null }, { lastCollectionEscalatedAt: { $lte: cutoff } }] },
      { $set: { lastCollectionEscalatedAt: now, collectionEscalationEventId: `kot-collection:${ticket._id}:${nextLevel}`, ...(ticket.collectionOverdueAt ? {} : { collectionOverdueAt: now }) }, $inc: { collectionEscalationLevel: 1 } },
      { new: true },
    );
    if (!claimed) continue;
    const loaded = await loadTicket(claimed._id);
    if (loaded && (assignment?.waiter || managers.length)) await notifyCollection({ ticket: { ...loaded, collectionDueAt: claimed.collectionDueAt }, assignment, managers, now, level: nextLevel });
    escalated += 1;
  }
  return { scanned: candidates.length, escalated };
};
