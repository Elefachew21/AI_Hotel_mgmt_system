import mongoose from "mongoose";
import GroupReservation from "../models/GroupReservation.js";
import Reservation from "../models/Reservation.js";
import Customer from "../models/Customer.js";
import Room from "../models/Room.js";
import { assertActivePermission } from "./permission.service.js";
import { recordAuditEvent } from "./auditLog.service.js";
import {
  RESERVATION_HOLD_MS,
  acquireRoomBookingLock,
  expirePendingReservations,
  findOverlappingBlockingReservation,
  assertRoomTypeAvailableForNewReservation,
} from "./reservation.service.js";
import { ensureSequenceInitialized, generateGroupReservationNumber, generateReservationNumber } from "./sequence.service.js";
import { emitFeatureEvent } from "../realtime/feature.events.js";
import { emitGroupReservationStatusEvent, synchronizeGroupReservationStatus } from "./groupReservation.lifecycle.service.js";
import { getFolioTotals } from "./folio.service.js";
import Folio from "../models/Folio.js";
import FolioItem from "../models/FolioItem.js";
import Payment from "../models/Payment.js";

const error = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const actorId = (actor) => actor?.id || actor?._id;

const financialActivityExists = async ({ reservation, individualFolio, masterFolio, session }) => {
  const individualItem = individualFolio
    ? await FolioItem.exists({ folio: individualFolio._id }).session(session)
    : null;
  const individualPayment = individualFolio
    ? await Payment.exists({ folio: individualFolio._id }).session(session)
    : null;
  const masterItem = masterFolio
    ? await FolioItem.exists({ folio: masterFolio._id, originReservation: reservation._id }).session(session)
    : null;
  return Boolean(individualItem || individualPayment || masterItem);
};

const groupWithReservations = async (id) => {
  const group = await GroupReservation.findById(id)
    .populate("organizerCustomer")
    .populate("createdBy", "firstName lastName email")
    .populate("masterFolio", "_id status customer")
    .lean();
  if (!group) throw error("Group reservation not found", 404);
  const reservations = await Reservation.find({ groupReservation: id })
    .populate("customer")
    .populate("room")
    .sort({ createdAt: 1 })
    .lean();
  return { ...group, reservations, memberCount: reservations.length };
};

const ensureMemberDates = (member) => {
  const checkInDate = new Date(member.checkInDate);
  const checkOutDate = new Date(member.checkOutDate);
  if (!Number.isFinite(checkInDate.getTime()) || !Number.isFinite(checkOutDate.getTime()) || checkOutDate <= checkInDate) {
    throw error("Each member must have a valid date range", 400);
  }
  return { checkInDate, checkOutDate };
};

const lockOpenMasterFolio = async (group, session) => {
  if (!group.masterFolio) return null;
  const locked = await Folio.findOneAndUpdate(
    { _id: group.masterFolio, groupReservation: group._id, status: "OPEN" },
    { $inc: { paymentSequence: 1 } },
    { new: true, session },
  );
  if (!locked) throw error("The group Master Folio is closed or changed; retry", 409);
  return locked;
};

export const createGroupReservation = async ({ actor, name, organizerCustomer, contact = {}, billingMode = "SEPARATE", members }) => {
  assertActivePermission(actor, "group-reservations:create");
  if (!actorId(actor)) throw error("An authenticated actor is required", 403);
  if (billingMode !== "SEPARATE") throw error("Master group billing is not implemented", 400);
  if (!Array.isArray(members) || members.length === 0) throw error("At least one group member is required", 400);

  await ensureSequenceInitialized("GROUP_RESERVATION", 0);
  await ensureSequenceInitialized("RESERVATION", 0);
  const session = await mongoose.startSession();
  let groupId;
  try {
    await session.withTransaction(async () => {
      if (!await Customer.findById(organizerCustomer).session(session)) throw error("Organizer customer not found", 404);

      const roomIds = [...new Set(members.map((member) => String(member.roomId)))].sort();
      const rooms = new Map();
      for (const roomId of roomIds) {
        const room = await acquireRoomBookingLock(roomId, session);
        await assertRoomTypeAvailableForNewReservation(room, session);
        rooms.set(roomId, room);
      }

      const requestedRanges = new Map();
      for (const member of members) {
        const { checkInDate, checkOutDate } = ensureMemberDates(member);
        const roomKey = String(member.roomId);
        const ranges = requestedRanges.get(roomKey) || [];
        if (ranges.some((range) => range.checkInDate < checkOutDate && range.checkOutDate > checkInDate)) {
          throw error("Group members cannot overlap for the same room", 409);
        }
        ranges.push({ checkInDate, checkOutDate });
        requestedRanges.set(roomKey, ranges);
      }

      for (const member of members) {
        if (!await Customer.findById(member.customerId).session(session)) throw error("Group member customer not found", 404);
        const room = rooms.get(String(member.roomId));
        const { checkInDate, checkOutDate } = ensureMemberDates(member);
        if (room.status === "OUT_OF_SERVICE") throw error(`Room ${room.roomNumber} is out of service`, 409);
        if (member.numberOfGuests > room.capacity) throw error(`Room capacity is ${room.capacity} guest(s)`, 409);
        const now = new Date();
        await expirePendingReservations({ roomId: room._id, now, session });
        const conflict = await findOverlappingBlockingReservation({ roomId: room._id, checkInDate, checkOutDate, now, session });
        if (conflict) throw error(`Room ${room.roomNumber} is already reserved for the selected dates`, 409);
      }

      const groupNumber = await generateGroupReservationNumber(session);
      const [group] = await GroupReservation.create([{
        groupNumber,
        name: name.trim(),
        organizerCustomer,
        contact: {
          email: contact.email?.trim() || null,
          phone: contact.phone?.trim() || null,
        },
        status: "ACTIVE",
        billingMode: "SEPARATE",
        createdBy: actorId(actor),
      }], { session });
      groupId = group._id;

      for (const member of members) {
        const { checkInDate, checkOutDate } = ensureMemberDates(member);
        const now = new Date();
        const reservationNumber = await generateReservationNumber(session);
        await Reservation.create([{
          reservationNumber,
          customer: member.customerId,
          room: member.roomId,
          checkInDate,
          checkOutDate,
          numberOfGuests: member.numberOfGuests,
          pricePerNight: rooms.get(String(member.roomId)).pricePerNight,
          totalAmount: Math.ceil((checkOutDate - checkInDate) / (1000 * 60 * 60 * 24)) * rooms.get(String(member.roomId)).pricePerNight,
          specialRequests: member.specialRequests,
          status: "PENDING",
          holdExpiresAt: new Date(now.getTime() + RESERVATION_HOLD_MS),
          groupReservation: group._id,
          createdAt: now,
          updatedAt: now,
        }], { session });
      }

      await recordAuditEvent({
        actor: actorId(actor),
        actorRole: actor.roleRef?.name || actor.role,
        action: "GROUP_RESERVATION_CREATED",
        resourceType: "GroupReservation",
        resourceId: group._id,
        details: { groupNumber, memberCount: members.length, billingMode: "SEPARATE" },
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  const result = await groupWithReservations(groupId);
  emitFeatureEvent("group-reservations", "created", {
    eventId: `group-reservation:${groupId}:created`,
    resourceId: groupId,
    groupNumber: result.groupNumber,
    status: result.status,
    memberCount: result.reservations.length,
    occurredAt: new Date().toISOString(),
    actorId: actorId(actor),
  });
  return result;
};

export const getGroupReservation = async ({ actor, id }) => {
  assertActivePermission(actor, "group-reservations:read");
  return groupWithReservations(id);
};

export const getGroupBillingSummary = async ({ actor, id }) => {
  assertActivePermission(actor, "folios:read");
  if (!actorId(actor)) throw error("An authenticated actor is required", 403);
  const group = await GroupReservation.findById(id).lean();
  if (!group) throw error("Group reservation not found", 404);
  const masterFolio = group.masterFolio
    ? await Folio.findById(group.masterFolio).lean()
    : await Folio.findOne({ groupReservation: group._id }).lean();

  const reservations = await Reservation.find({ groupReservation: id })
    .populate("customer", "firstName lastName")
    .populate("room", "roomNumber")
    .sort({ createdAt: 1 })
    .lean();
  const entries = await Promise.all(reservations.map(async (reservation) => {
    const folio = await Folio.findOne({ reservation: reservation._id }).lean();
    const individualCharges = folio ? await FolioItem.find({ folio: folio._id }).sort({ createdAt: 1 }).lean() : [];
    const masterCharges = masterFolio
      ? await FolioItem.find({ folio: masterFolio._id, originReservation: reservation._id }).lean()
      : [];
    if (!folio) return {
      reservationId: reservation._id,
      reservationNumber: reservation.reservationNumber || null,
      guest: reservation.customer || null,
      room: reservation.room || null,
      folio: null,
      folioStatus: "MISSING",
      totals: null,
      billingMode: reservation.billingMode || "INDIVIDUAL",
      masterFolio: reservation.billingMode === "MASTER" && masterFolio ? { _id: masterFolio._id, status: masterFolio.status } : null,
      masterCharges,
      individualCharges,
    };
    return {
      reservationId: reservation._id,
      reservationNumber: reservation.reservationNumber || null,
      guest: reservation.customer || null,
      room: reservation.room || null,
      folio: { _id: folio._id },
      folioStatus: folio.status,
      totals: await getFolioTotals(folio._id),
      billingMode: reservation.billingMode || "INDIVIDUAL",
      masterFolio: reservation.billingMode === "MASTER" && masterFolio ? { _id: masterFolio._id, status: masterFolio.status } : null,
      masterCharges,
      individualCharges,
    };
  }));
  const masterTotals = masterFolio
    ? await getFolioTotals(masterFolio._id)
    : null;
  const totals = masterTotals
    ? masterTotals
    : entries.reduce((sum, entry) => {
      if (!entry.totals) return sum;
      sum.totalCharges += entry.totals.totalCharges;
      sum.totalPaid += entry.totals.totalPaid;
      sum.balanceDue += entry.totals.balanceDue;
      sum.overpaidAmount += entry.totals.overpaidAmount;
      return sum;
    }, { totalCharges: 0, totalPaid: 0, balanceDue: 0, overpaidAmount: 0 });
  return {
    group: { _id: group._id, groupNumber: group.groupNumber, name: group.name, status: group.status, billingMode: group.billingMode },
    masterFolio: masterFolio ? { _id: masterFolio._id, status: masterFolio.status, totals: masterTotals } : null,
    reservations: entries,
    totals,
    missingFolios: entries.filter((entry) => entry.folioStatus === "MISSING").map((entry) => entry.reservationId),
  };
};

export const createMasterFolio = async ({ actor, groupId }) => {
  assertActivePermission(actor, "group-reservations:update");
  if (!actorId(actor)) throw error("An authenticated actor is required", 403);
  const session = await mongoose.startSession();
  let masterFolioId;
  try {
    await session.withTransaction(async () => {
      const group = await GroupReservation.findOne({ _id: groupId, status: "ACTIVE", masterFolio: null }).session(session);
      if (!group) {
        const existing = await GroupReservation.findById(groupId).session(session);
        if (!existing) throw error("Group reservation not found", 404);
        if (existing.masterFolio || await Folio.exists({ groupReservation: groupId }).session(session)) {
          throw error("The group already has a Master Folio", 409);
        }
        throw error("Only active groups can have a Master Folio", 409);
      }
      const organizer = await Customer.findById(group.organizerCustomer).session(session);
      if (!organizer) throw error("Organizer customer not found", 404);
      masterFolioId = new mongoose.Types.ObjectId();
      const updated = await GroupReservation.findOneAndUpdate(
        { _id: group._id, masterFolio: null },
        { $set: { masterFolio: masterFolioId, billingMode: "MASTER" } },
        { new: true, session },
      );
      if (!updated) throw error("The group changed; retry Master Folio creation", 409);
      await Folio.create([{
        _id: masterFolioId,
        reservation: null,
        groupReservation: group._id,
        customer: organizer._id,
        status: "OPEN",
      }], { session });
      await recordAuditEvent({
        actor: actorId(actor),
        actorRole: actor.roleRef?.name || actor.role,
        action: "MASTER_FOLIO_CREATED",
        resourceType: "Folio",
        resourceId: masterFolioId,
        details: { groupId: group._id },
        session,
      });
    });
  } finally {
    await session.endSession();
  }
  return Folio.findById(masterFolioId).populate("groupReservation");
};

export const updateReservationBillingMode = async ({ actor, reservationId, billingMode }) => {
  assertActivePermission(actor, "group-reservations:update");
  if (!actorId(actor)) throw error("An authenticated actor is required", 403);
  if (!["INDIVIDUAL", "MASTER"].includes(billingMode)) throw error("Invalid billing mode", 400);
  const session = await mongoose.startSession();
  let updatedReservation;
  try {
    await session.withTransaction(async () => {
      const reservation = await Reservation.findById(reservationId).session(session);
      if (!reservation) throw error("Reservation not found", 404);
      const group = reservation.groupReservation
        ? await GroupReservation.findById(reservation.groupReservation).session(session)
        : null;
      if (billingMode === "MASTER") {
        if (!group) throw error("Only group reservations can use Master billing", 409);
        const masterFolio = group.masterFolio
          ? await Folio.findById(group.masterFolio).session(session)
          : await Folio.findOne({ groupReservation: group._id }).session(session);
        if (!masterFolio || masterFolio.status !== "OPEN") throw error("An open Master Folio is required", 409);
      }
      const individualFolio = await Folio.findOne({ reservation: reservation._id }).session(session);
      const masterFolio = group?.masterFolio
        ? await Folio.findById(group.masterFolio).session(session)
        : null;
      if (await financialActivityExists({ reservation, individualFolio, masterFolio, session })) {
        throw error("Billing mode cannot change after financial activity has been posted", 409);
      }
      const expectedBillingVersion = Number.isInteger(reservation.billingVersion)
        ? reservation.billingVersion
        : 0;
      const changed = await Reservation.findOneAndUpdate(
        {
          _id: reservation._id,
          billingMode: reservation.billingMode || "INDIVIDUAL",
          billingVersion: expectedBillingVersion,
        },
        { $set: { billingMode }, $inc: { billingVersion: 1 } },
        { new: true, session },
      );
      if (!changed) throw error("The reservation changed; retry billing-mode update", 409);
      await recordAuditEvent({
        actor: actorId(actor),
        actorRole: actor.roleRef?.name || actor.role,
        action: "RESERVATION_BILLING_MODE_UPDATED",
        resourceType: "Reservation",
        resourceId: reservation._id,
        details: { billingMode },
        session,
      });
      updatedReservation = changed;
    });
  } finally {
    await session.endSession();
  }
  return updatedReservation;
};

export const listGroupReservations = async ({ actor, page = 1, limit = 20 } = {}) => {
  assertActivePermission(actor, "group-reservations:read");
  const currentPage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const currentLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 100);
  const [groups, total] = await Promise.all([
    GroupReservation.find().sort({ createdAt: -1 }).skip((currentPage - 1) * currentLimit).limit(currentLimit).lean(),
    GroupReservation.countDocuments(),
  ]);
  const memberCounts = await Reservation.aggregate([
    { $match: { groupReservation: { $in: groups.map((group) => group._id) } } },
    { $group: { _id: "$groupReservation", count: { $sum: 1 } } },
  ]);
  const counts = new Map(memberCounts.map((entry) => [String(entry._id), entry.count]));
  return { groups: groups.map((group) => ({ ...group, memberCount: counts.get(String(group._id)) || 0 })), pagination: { page: currentPage, limit: currentLimit, total, pages: Math.ceil(total / currentLimit) } };
};

export const addReservationToGroup = async ({ actor, groupId, reservationId }) => {
  assertActivePermission(actor, "group-reservations:update");
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const group = await GroupReservation.findOne({ _id: groupId, status: "ACTIVE" }).session(session);
      if (!group) throw error("Active group reservation not found", 404);
      const reservation = await Reservation.findById(reservationId).session(session);
      if (!reservation) throw error("Reservation not found", 404);
      await lockOpenMasterFolio(group, session);
      if (reservation.groupReservation) throw error("Reservation already belongs to a group", 409);
      if (!["PENDING", "CONFIRMED"].includes(reservation.status)) throw error("Reservation cannot be added in its current state", 409);
      const now = new Date();
      if (reservation.status === "PENDING" && (!reservation.holdExpiresAt || reservation.holdExpiresAt <= now)) {
        throw error("Reservation hold has expired or is invalid", 409);
      }
      const room = await acquireRoomBookingLock(reservation.room, session);
      if (room.status === "OUT_OF_SERVICE") throw error("Room is out of service", 409);
      await expirePendingReservations({ roomId: reservation.room, now, session });
      const conflict = await findOverlappingBlockingReservation({
        roomId: reservation.room,
        checkInDate: reservation.checkInDate,
        checkOutDate: reservation.checkOutDate,
        now,
        excludeId: reservation._id,
        session,
      });
      if (conflict) throw error("Reservation conflicts with another active reservation", 409);
      reservation.groupReservation = group._id;
      await reservation.save({ session });
      await recordAuditEvent({ actor: actorId(actor), actorRole: actor.roleRef?.name || actor.role, action: "GROUP_RESERVATION_MEMBER_ADDED", resourceType: "GroupReservation", resourceId: group._id, details: { reservationId }, session });
    });
  } finally { await session.endSession(); }
  return groupWithReservations(groupId);
};

export const removeReservationFromGroup = async ({ actor, groupId, reservationId }) => {
  assertActivePermission(actor, "group-reservations:update");
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const group = await GroupReservation.findOne({ _id: groupId, status: "ACTIVE" }).session(session);
      if (!group) throw error("Active group reservation not found", 404);
      if (group.billingMode === "MASTER" || group.masterFolio) throw error("Members cannot be removed after Master billing is enabled", 409);
      const reservation = await Reservation.findOne({ _id: reservationId, groupReservation: group._id }).session(session);
      if (!reservation) throw error("Reservation is not a member of this group", 404);
      if (!["PENDING", "CONFIRMED"].includes(reservation.status)) throw error("Reservation cannot be removed in its current state", 409);
      const individualFolio = await Folio.findOne({ reservation: reservation._id }).session(session);
      if (await financialActivityExists({ reservation, individualFolio, masterFolio: null, session })) throw error("A member with financial activity cannot be removed", 409);
      reservation.groupReservation = null;
      reservation.billingMode = "INDIVIDUAL";
      reservation.billingVersion = (reservation.billingVersion || 0) + 1;
      await reservation.save({ session });
      await recordAuditEvent({ actor: actorId(actor), actorRole: actor.roleRef?.name || actor.role, action: "GROUP_RESERVATION_MEMBER_REMOVED", resourceType: "GroupReservation", resourceId: group._id, details: { reservationId }, session });
    });
  } finally { await session.endSession(); }
  return groupWithReservations(groupId);
};

export const cancelGroupReservation = async ({ actor, id }) => {
  assertActivePermission(actor, "group-reservations:cancel");
  const session = await mongoose.startSession();
  let statusChange = null;
  try {
    await session.withTransaction(async () => {
      const group = await GroupReservation.findOne({ _id: id, status: "ACTIVE" }).session(session);
      if (!group) throw error("Active group reservation not found", 404);
      await lockOpenMasterFolio(group, session);
      const members = await Reservation.find({ groupReservation: id }).session(session);
      if (members.some((reservation) => ["CHECKED_IN", "CHECKED_OUT"].includes(reservation.status))) throw error("Checked-in or checked-out group members cannot be cancelled", 409);
      await Reservation.updateMany({ groupReservation: id, status: { $in: ["PENDING", "CONFIRMED"] } }, { $set: { status: "CANCELLED", holdExpiresAt: null } }, { session });
      group.cancelledAt = new Date();
      group.cancelledBy = actorId(actor);
      await group.save({ session });
      statusChange = await synchronizeGroupReservationStatus({ groupId: id, session });
      if (members.length === 0) {
        group.status = "CANCELLED";
        await group.save({ session });
        statusChange = { group, changed: true };
      }
      await recordAuditEvent({ actor: actorId(actor), actorRole: actor.roleRef?.name || actor.role, action: "GROUP_RESERVATION_CANCELLED", resourceType: "GroupReservation", resourceId: group._id, session });
    });
  } finally { await session.endSession(); }
  const result = await groupWithReservations(id);
  if (statusChange?.changed) emitGroupReservationStatusEvent({ groupId: id, status: statusChange.group.status, actorId: actorId(actor) });
  return result;
};
