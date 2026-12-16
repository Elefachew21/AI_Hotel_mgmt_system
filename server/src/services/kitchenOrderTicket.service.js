import mongoose from "mongoose";
import KitchenOrderTicket from "../models/KitchenOrderTicket.js";
import KitchenOrderAssignmentHistory from "../models/KitchenOrderAssignmentHistory.js";
import KitchenOrderEstimateHistory from "../models/KitchenOrderEstimateHistory.js";
import FoodOrder from "../models/FoodOrder.js";
import User from "../models/User.js";
import { generateKotNumber } from "./sequence.service.js";
import FoodOrderItem from "../models/FoodOrderItem.js";
import {
  emitKotCancelled,
  emitKotAssigned,
  emitKotReady,
  emitKotStarted,
} from "../realtime/kitchen.events.js";
import { assertActivePermission, hasActivePermission } from "./permission.service.js";
import RestaurantTableWaiterAssignment from "../models/RestaurantTableWaiterAssignment.js";
import { createNotification } from "./notification.service.js";
import { consumeRecipeIngredients, releaseRecipeIngredients } from "./restaurantInventory.service.js";
import { recordAuditEvent } from "./auditLog.service.js";
import { queueKotReadySms, resolveActiveWaiterAssignment } from "./sms.service.js";
import logger from "../config/logger.js";
import { readKitchenTimingSettings } from "./kitchenMonitoring.service.js";
const invalidTransition = (from, to) => {
  const error = new Error(
    `Invalid KOT status transition from ${from} to ${to}`,
  );

  error.statusCode = 409;

  return error;
};

const chefForAssignment = async (chefId, session = null) => {
  const chef = await User.findById(chefId)
    .select("firstName lastName status roleRef")
    .populate({ path: "roleRef", select: "name isActive permissions", populate: { path: "permissions", select: "key isActive" } })
    .session(session);
  if (!chef || !hasActivePermission(chef, "kitchen:kots:accept")) {
    const error = new Error("The selected chef is not an active authorized kitchen staff member");
    error.statusCode = 400;
    throw error;
  }
  return chef;
};

export const createKitchenOrderTicket = async ({
  foodOrderId,
  dbSession = null,
}) => {
  const foodOrder = await FoodOrder.findById(foodOrderId).session(dbSession);

  if (!foodOrder) {
    const error = new Error("Food order not found");
    error.statusCode = 404;
    throw error;
  }

  if (foodOrder.status === "CANCELLED") {
    const error = new Error("Cannot create KOT for a cancelled food order");

    error.statusCode = 409;
    throw error;
  }

  const existingKot = await KitchenOrderTicket.findOne({
    foodOrder: foodOrder._id,
  }).session(dbSession);

  if (existingKot) {
    const error = new Error(
      "Kitchen order ticket already exists for this food order",
    );

    error.statusCode = 409;
    throw error;
  }

  const kotNumber = await generateKotNumber(dbSession);
  const timing = await readKitchenTimingSettings({ session: dbSession });
  const createdAt = new Date();

  const [kot] = await KitchenOrderTicket.create(
    [
      {
        kotNumber,
        foodOrder: foodOrder._id,
        table: foodOrder.table,
        status: "PENDING",
        acknowledgmentDueAt: new Date(createdAt.getTime() + timing.acknowledgmentTargetMinutes * 60 * 1000),
      },
    ],
    {
      session: dbSession,
    },
  );

  return kot;
};

export const getKitchenOrderTickets = async ({ status = null, actor } = {}) => {
  if (!hasActivePermission(actor, "kitchen:kots:read") && !hasActivePermission(actor, "restaurant:waiter:serve") && !hasActivePermission(actor, "restaurant:manage")) {
    const error = new Error("You do not have permission to view kitchen orders"); error.statusCode = 403; throw error;
  }
  const filter = {};

  if (status) {
    filter.status = status;
  }

  if (hasActivePermission(actor, "restaurant:waiter:serve") && !hasActivePermission(actor, "restaurant:manage")) {
    const assignments = await RestaurantTableWaiterAssignment.find({ waiter: actor.id || actor._id, active: true }).select("table").lean();
    filter.table = { $in: assignments.map((assignment) => assignment.table) };
  }

  const tickets = await KitchenOrderTicket.find(filter)
    .populate("foodOrder", "orderNumber totalAmount customerNotes status")
    .populate("table", "tableNumber")
    .populate("assignedChef", "firstName lastName role")
    .populate("acceptedBy", "firstName lastName role")
    .sort({ createdAt: 1 })
    .lean();
  const orderIds = tickets.map((ticket) => ticket.foodOrder?._id).filter(Boolean);
  const items = await FoodOrderItem.find({ order: { $in: orderIds } }).lean();
  const assignments = await RestaurantTableWaiterAssignment.find({ table: { $in: tickets.map((ticket) => ticket.table?._id || ticket.table) }, active: true })
    .populate("waiter", "firstName lastName status").lean();
  return tickets.map((ticket) => ({ ...ticket, assignedWaiter: assignments.find((assignment) => String(assignment.table) === String(ticket.table?._id || ticket.table))?.waiter || null, items: items.filter((item) => String(item.order) === String(ticket.foodOrder._id)) }));
};

export const getKitchenOrderTicketById = async (kotId, actor = null) => {
  if (actor && !hasActivePermission(actor, "kitchen:kots:read") && !hasActivePermission(actor, "restaurant:waiter:serve") && !hasActivePermission(actor, "restaurant:manage")) {
    const error = new Error("You do not have permission to view kitchen orders"); error.statusCode = 403; throw error;
  }
  const kot = await KitchenOrderTicket.findById(kotId)
    .populate("foodOrder", "orderNumber totalAmount customerNotes status")
    .populate("table", "tableNumber")
    .populate("assignedChef", "firstName lastName role")
    .populate("acceptedBy", "firstName lastName role")
    .lean();

  if (!kot) {
    const error = new Error("Kitchen order ticket not found");
    error.statusCode = 404;
    throw error;
  }

  const items = await FoodOrderItem.find({
    order: kot.foodOrder._id,
  }).lean();

  const assignmentHistory = await KitchenOrderAssignmentHistory.find({ kitchenOrderTicket: kot._id })
    .populate("previousChef", "firstName lastName role")
    .populate("newChef", "firstName lastName role")
    .populate("performedBy", "firstName lastName role")
    .sort({ createdAt: 1 })
    .lean();

  return {
    ...kot,
    items,
    assignmentHistory,
  };
};

export const getKitchenChefs = async (actor) => {
  if (!hasActivePermission(actor, "kitchen:kots:read")) {
    const error = new Error("You do not have permission to view kitchen staff");
    error.statusCode = 403;
    throw error;
  }
  const users = await User.find({ status: "ACTIVE" })
    .select("firstName lastName role roleRef")
    .populate({ path: "roleRef", select: "name isActive permissions", populate: { path: "permissions", select: "key isActive" } })
    .sort({ firstName: 1, lastName: 1 })
    .lean();
  return users
    .filter((user) => hasActivePermission(user, "kitchen:kots:accept"))
    .map((user) => ({ _id: user._id, firstName: user.firstName, lastName: user.lastName, role: user.role }));
};

export const acceptKot = async (kotId, actor, estimateOrRequestId = null, requestId = null) => {
  assertActivePermission(actor, "kitchen:kots:accept");
  const legacyRequestId = requestId === null && typeof estimateOrRequestId === "string";
  if (legacyRequestId) requestId = estimateOrRequestId;
  const requestedEstimate = legacyRequestId || estimateOrRequestId === null || estimateOrRequestId === undefined ? null : Number(estimateOrRequestId);
  const userId = actor.id || actor._id;
  const session = await mongoose.startSession();
  let updatedId;
  try {
    await session.withTransaction(async () => {
      const timing = await readKitchenTimingSettings({ session });
      const estimateMinutes = requestedEstimate === null ? timing.defaultEstimateMinutes : requestedEstimate;
      if (!Number.isInteger(estimateMinutes) || estimateMinutes < 1 || estimateMinutes > 1440) { const error = new Error("Estimated duration must be a whole number of minutes between 1 and 1440"); error.statusCode = 400; throw error; }
      const acceptedAt = new Date();
      const updated = await KitchenOrderTicket.findOneAndUpdate(
        { _id: kotId, status: "PENDING", assignedChef: null },
        { $set: { assignedChef: userId, acceptedBy: userId, acceptedAt, estimatedDurationMinutes: estimateMinutes, estimatedCompletionAt: new Date(acceptedAt.getTime() + estimateMinutes * 60000), estimateSetBy: userId, estimateSetAt: acceptedAt, estimateRevision: 1, estimateOverdueAt: null, estimateEscalationLevel: 0, lastEstimateEscalatedAt: null, estimateEscalationEventId: null }, $inc: { assignmentVersion: 1 } },
        { new: true, session },
      );
      if (!updated) {
        const existing = await KitchenOrderTicket.findById(kotId).session(session);
        if (!existing) { const error = new Error("Kitchen order ticket not found"); error.statusCode = 404; throw error; }
        const error = new Error(existing.assignedChef ? "This kitchen order has already been accepted by another chef" : "Only pending kitchen orders can be accepted");
        error.statusCode = 409;
        throw error;
      }
      await KitchenOrderAssignmentHistory.create([{ kitchenOrderTicket: updated._id, action: "ACCEPTED", previousChef: null, newChef: userId, performedBy: userId, assignmentVersion: updated.assignmentVersion }], { session });
      await KitchenOrderEstimateHistory.create([{ kitchenOrderTicket: updated._id, newDurationMinutes: estimateMinutes, newCompletionAt: updated.estimatedCompletionAt, changedBy: userId, revision: 1, reason: "Initial estimate at acceptance" }], { session });
      await recordAuditEvent({ actor: userId, actorRole: actor.roleRef?.name || actor.role, action: "KITCHEN_KOT_ACCEPTED", resourceType: "KitchenOrderTicket", resourceId: updated._id, requestId, details: { newChef: userId, assignmentVersion: updated.assignmentVersion, estimatedDurationMinutes: estimateMinutes }, session });
      updatedId = updated._id;
    });
  } finally { await session.endSession(); }
  const updatedKot = await getKitchenOrderTicketById(updatedId);
  emitKotAssigned(updatedKot);
  return updatedKot;
};

export const updateKotEstimate = async (kotId, estimatedDurationMinutes, reason, actor, requestId = null) => {
  assertActivePermission(actor, "kitchen:kots:accept");
  const minutes = Number(estimatedDurationMinutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) { const error = new Error("Estimated duration must be a whole number of minutes between 1 and 1440"); error.statusCode = 400; throw error; }
  const userId = actor.id || actor._id;
  const canManage = hasActivePermission(actor, "restaurant:manage");
  const session = await mongoose.startSession();
  let updatedId;
  try {
    await session.withTransaction(async () => {
      const kot = await KitchenOrderTicket.findById(kotId).session(session);
      if (!kot) { const error = new Error("Kitchen order ticket not found"); error.statusCode = 404; throw error; }
      if (!["PENDING", "PREPARING", "COOKING"].includes(kot.status) || !kot.assignedChef) { const error = new Error("Only accepted active kitchen orders can have their estimate revised"); error.statusCode = 409; throw error; }
      if (!canManage && String(kot.assignedChef) !== String(userId)) { const error = new Error("Only the responsible chef or an authorized manager can revise this estimate"); error.statusCode = 403; throw error; }
      const acceptedAt = kot.acceptedAt || new Date();
      const completionAt = new Date(acceptedAt.getTime() + minutes * 60000);
      const previous = { previousDurationMinutes: kot.estimatedDurationMinutes, previousCompletionAt: kot.estimatedCompletionAt };
      kot.estimatedDurationMinutes = minutes;
      kot.estimatedCompletionAt = completionAt;
      kot.estimateSetBy = userId;
      kot.estimateSetAt = new Date();
      kot.estimateRevision = Number(kot.estimateRevision || 0) + 1;
      kot.estimateOverdueAt = null;
      kot.lastEstimateEscalatedAt = null;
      kot.estimateEscalationEventId = null;
      await kot.save({ session });
      await KitchenOrderEstimateHistory.create([{ kitchenOrderTicket: kot._id, ...previous, newDurationMinutes: minutes, newCompletionAt: completionAt, changedBy: userId, revision: kot.estimateRevision, reason }], { session });
      await recordAuditEvent({ actor: userId, actorRole: actor.roleRef?.name || actor.role, action: "KITCHEN_KOT_ESTIMATE_UPDATED", resourceType: "KitchenOrderTicket", resourceId: kot._id, requestId, details: { ...previous, newDurationMinutes: minutes, reason, revision: kot.estimateRevision }, session });
      updatedId = kot._id;
    });
  } finally { await session.endSession(); }
  const updatedKot = await getKitchenOrderTicketById(updatedId);
  emitKotAssigned(updatedKot);
  return updatedKot;
};

export const reassignKot = async (kotId, chefId, reason, actor, requestId = null) => {
  assertActivePermission(actor, "kitchen:kots:reassign");
  const userId = actor.id || actor._id;
  const session = await mongoose.startSession();
  let updatedId;
  try {
    await session.withTransaction(async () => {
      const kot = await KitchenOrderTicket.findById(kotId).session(session);
      if (!kot) { const error = new Error("Kitchen order ticket not found"); error.statusCode = 404; throw error; }
      if (!["PENDING", "PREPARING", "COOKING"].includes(kot.status)) { const error = new Error("Only active kitchen orders can be reassigned"); error.statusCode = 409; throw error; }
      if (!kot.assignedChef) { const error = new Error("A kitchen order must be accepted before it can be reassigned"); error.statusCode = 409; throw error; }
      if (String(kot.assignedChef) === String(chefId)) { const error = new Error("The selected chef is already responsible for this order"); error.statusCode = 409; throw error; }
      const chef = await chefForAssignment(chefId, session);
      const previousChef = kot.assignedChef;
      kot.assignedChef = chef._id;
      kot.assignmentVersion += 1;
      await kot.save({ session });
      await KitchenOrderAssignmentHistory.create([{ kitchenOrderTicket: kot._id, action: "REASSIGNED", previousChef, newChef: chef._id, performedBy: userId, reason, assignmentVersion: kot.assignmentVersion }], { session });
      await recordAuditEvent({ actor: userId, actorRole: actor.roleRef?.name || actor.role, action: "KITCHEN_KOT_REASSIGNED", resourceType: "KitchenOrderTicket", resourceId: kot._id, requestId, details: { previousChef, newChef: chef._id, reason, assignmentVersion: kot.assignmentVersion }, session });
      updatedId = kot._id;
    });
  } finally { await session.endSession(); }
  const updatedKot = await getKitchenOrderTicketById(updatedId);
  emitKotAssigned(updatedKot);
  return updatedKot;
};
const transitionKotStatus = async ({ kotId, nextStatus, actor, permission, cancellationReason = null, requestId = null }) => {
  assertActivePermission(actor, permission);
  const userId = actor.id || actor._id;
  const session = await mongoose.startSession();
  let updatedId;
  try {
    await session.withTransaction(async () => {
      const kot = await KitchenOrderTicket.findById(kotId).session(session);
      if (!kot) {
        const error = new Error("Kitchen order ticket not found");
        error.statusCode = 404;
        throw error;
      }

  const currentStatus = kot.status === "COOKING" ? "PREPARING" : kot.status;

      if (nextStatus === "CANCELLED" && currentStatus === "PREPARING" && !hasActivePermission(actor, "restaurant:manage")) {
        const error = new Error("Preparing orders require restaurant manager authorization to cancel");
        error.statusCode = 403;
        throw error;
      }

      if (nextStatus === "CANCELLED" && !cancellationReason) {
        const error = new Error("A cancellation reason is required");
        error.statusCode = 400;
        throw error;
      }

  const allowedTransitions = {
    PENDING: ["PREPARING", "COOKING", "CANCELLED"],
    PREPARING: ["READY", "CANCELLED"],
    COOKING: ["READY", "CANCELLED"],
    READY: ["SERVED"],
    SERVED: [],
    CANCELLED: [],
  };

      if (!allowedTransitions[currentStatus] || !allowedTransitions[currentStatus].includes(nextStatus)) {
        throw invalidTransition(currentStatus, nextStatus);
      }

      if (currentStatus === "PENDING" && ["PREPARING", "COOKING"].includes(nextStatus) && !kot.assignedChef) {
        const error = new Error("A kitchen order must be accepted by a chef before preparation starts");
        error.statusCode = 409;
        throw error;
      }
      if (currentStatus === "PENDING" && ["PREPARING", "COOKING"].includes(nextStatus) && String(kot.assignedChef) !== String(userId)) {
        const error = new Error("Only the responsible chef can start preparation");
        error.statusCode = 403;
        throw error;
      }

  kot.status = nextStatus;

  if (nextStatus === "COOKING" || nextStatus === "PREPARING") {
    kot.startedAt = new Date();
    kot.startedBy = userId;
    const timing = await readKitchenTimingSettings({ session });
    kot.preparationDueAt = new Date(kot.startedAt.getTime() + timing.preparationTargetMinutes * 60 * 1000);
  }

  if (nextStatus === "READY") {
    kot.readyAt = new Date();
    kot.completedBy = userId;
    const timing = await readKitchenTimingSettings({ session });
    kot.collectionDueAt = new Date(kot.readyAt.getTime() + timing.collectionTargetMinutes * 60 * 1000);
  }

  if (nextStatus === "SERVED") {
    kot.servedAt = new Date();
    kot.servedBy = userId;
  }

  if (nextStatus === "CANCELLED") {
    kot.cancelledAt = new Date();
    kot.cancelledBy = userId;
    kot.cancellationReason = cancellationReason;
  }

      await kot.save({ session });
      const orderStatus = nextStatus === "PREPARING" || nextStatus === "COOKING" ? "PREPARING" : nextStatus === "READY" ? "READY" : nextStatus === "SERVED" ? "COMPLETED" : nextStatus;
      await FoodOrder.updateOne({ _id: kot.foodOrder }, { $set: { status: orderStatus } }, { session });
      if (nextStatus === "READY") await consumeRecipeIngredients({ orderId: kot.foodOrder, actorId: userId, session });
      if (nextStatus === "CANCELLED") await releaseRecipeIngredients({ orderId: kot.foodOrder, session });
      if (nextStatus === "CANCELLED") await recordAuditEvent({ actor: userId, actorRole: actor.roleRef?.name || actor.role, action: "KITCHEN_KOT_CANCELLED", resourceType: "KitchenOrderTicket", resourceId: kot._id, requestId, details: { reason: cancellationReason, previousStatus: currentStatus }, session });
      updatedId = kot._id;
    });
  } finally {
    await session.endSession();
  }
  const updatedKot = await getKitchenOrderTicketById(updatedId);

  if (nextStatus === "COOKING" || nextStatus === "PREPARING") {
    emitKotStarted(updatedKot);
  }

  if (nextStatus === "READY") {
    emitKotReady(updatedKot);
    try {
      const assignment = await resolveActiveWaiterAssignment(updatedKot.table._id || updatedKot.table);
      const notification = assignment
        ? await createNotification({ recipient: assignment.waiter, type: "RESTAURANT_KOT_READY", title: "Order ready", message: `Order ${updatedKot.kotNumber} for Table ${updatedKot.table.tableNumber} is ready for service.`, resourceType: "KitchenOrderTicket", resourceId: updatedKot._id, eventId: `kot-ready:${updatedKot._id}`, deduplicationKey: `kot-ready:${updatedKot._id}` })
        : null;
      await queueKotReadySms({ notification, kot: updatedKot, assignment });
    } catch (error) {
      // READY is authoritative; notification and SMS delivery must not undo it.
      logger.error({ err: error, kotId: updatedKot._id }, "Unable to queue KOT READY notifications");
    }
  }

  if (nextStatus === "CANCELLED") {
    emitKotCancelled(updatedKot);
  }
  return updatedKot;
};
export const startCooking = async (kotId, userId) => {
  return transitionKotStatus({
    kotId,
    nextStatus: "COOKING",
    actor: userId,
    permission: "kitchen:kots:transition",
  });
};

export const startPreparing = async (kotId, userId) => transitionKotStatus({ kotId, nextStatus: "PREPARING", actor: userId, permission: "kitchen:kots:transition" });

export const markKotReady = async (kotId, userId) => {
  return transitionKotStatus({
    kotId,
    nextStatus: "READY",
    actor: userId,
    permission: "kitchen:kots:transition",
  });
};

export const markKotServed = async (kotId, userId) => {
  const permission = hasActivePermission(userId, "restaurant:waiter:serve") ? "restaurant:waiter:serve" : "restaurant:manage";
  return transitionKotStatus({ kotId, nextStatus: "SERVED", actor: userId, permission });
};

export const cancelKot = async (kotId, userId, cancellationReason, requestId = null) => {
  return transitionKotStatus({
    kotId,
    nextStatus: "CANCELLED",
    actor: userId,
    permission: "kitchen:kots:cancel",
    cancellationReason,
    requestId,
  });
};
