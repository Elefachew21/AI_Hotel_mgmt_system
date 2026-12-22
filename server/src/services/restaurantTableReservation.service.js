import crypto from "crypto";
import RestaurantTableReservation from "../models/RestaurantTableReservation.js";
import RestaurantTable from "../models/RestaurantTable.js";
import { createNotification } from "./notification.service.js";
import { findActiveUsersWithPermission } from "./permission.service.js";

const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const reservationNumber = () => `RTR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
const activeStatuses = ["PENDING", "CONFIRMED"];
const statusTransitions = {
  PENDING: ["CONFIRMED", "REJECTED", "CANCELLED"],
  CONFIRMED: ["CANCELLED"],
  REJECTED: [],
  CANCELLED: [],
};

const publicProjection = (reservation) => ({
  reservationNumber: reservation.reservationNumber,
  publicToken: reservation.publicToken,
  reservationDate: reservation.reservationDate,
  reservationTime: reservation.reservationTime,
  partySize: reservation.partySize,
  seatingPreference: reservation.seatingPreference,
  guestName: reservation.guestName,
  status: reservation.status,
  rejectionReason: reservation.rejectionReason,
  table: reservation.status === "CONFIRMED" && reservation.table ? { ...reservation.table, publicToken: reservation.table.publicToken } : reservation.table,
});

const notifyRestaurantReservationStaff = async (reservation) => {
  try {
    const [managers, restaurantStaff] = await Promise.all([
      findActiveUsersWithPermission("restaurant:manage"),
      findActiveUsersWithPermission("restaurant:waiter:serve"),
    ]);
    const recipients = new Map([...managers, ...restaurantStaff].map((user) => [String(user._id), user]));
    await Promise.all([...recipients.values()].map((recipient) => createNotification({
      recipient: recipient._id,
      type: "RESTAURANT_TABLE_RESERVATION_SUBMITTED",
      title: "New restaurant table reservation",
      message: `${reservation.guestName} requested table ${reservation.reservationNumber} for ${reservation.reservationDate} at ${reservation.reservationTime}.`,
      resourceType: "RestaurantTableReservation",
      resourceId: reservation._id,
      eventId: `restaurant-table-reservation:${reservation._id}`,
      deduplicationKey: `restaurant-table-reservation:${reservation._id}`,
    })));
  } catch (error) {
    // Reservation persistence must not fail because a staff notification is unavailable.
    console.error("Restaurant table reservation created, but staff notification failed.", error);
  }
};

export const createRestaurantTableReservation = async (input) => {
  const date = String(input.reservationDate || "").trim();
  const time = String(input.reservationTime || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < new Date().toISOString().slice(0, 10)) throw fail("Choose a valid future restaurant reservation date.");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw fail("Choose a valid reservation time.");

  const tables = await RestaurantTable.find({ isActive: true, status: "AVAILABLE", capacity: { $gte: input.partySize } }).sort({ capacity: 1 }).lean();
  const occupied = await RestaurantTableReservation.find({ reservationDate: date, reservationTime: time, status: { $in: activeStatuses }, table: { $in: tables.map((table) => table._id) } }).select("table").lean();
  const occupiedIds = new Set(occupied.map((row) => String(row.table)));
  const table = tables.find((candidate) => !occupiedIds.has(String(candidate._id)));
  if (!table) throw fail("No suitable restaurant table is available for that time.", 409);

  const reservation = await RestaurantTableReservation.create({
    reservationNumber: reservationNumber(),
    reservationDate: date,
    reservationTime: time,
    partySize: Number(input.partySize),
    seatingPreference: String(input.seatingPreference || "").trim() || null,
    guestName: String(input.guestName || "").trim(),
    guestEmail: String(input.guestEmail || "").trim().toLowerCase(),
    guestPhone: String(input.guestPhone || "").trim(),
    notes: String(input.notes || "").trim() || null,
    table: table._id,
    status: "PENDING",
  });
  await notifyRestaurantReservationStaff(reservation);
  return publicProjection({ ...reservation.toObject(), table: { _id: table._id, tableNumber: table.tableNumber, capacity: table.capacity } });
};

export const getPublicRestaurantTableReservation = async (token) => {
  const reservation = await RestaurantTableReservation.findOne({ publicToken: token }).select("+publicToken").populate("table", "tableNumber capacity publicToken").lean();
  if (!reservation) throw fail("Restaurant table reservation not found.", 404);
  return publicProjection(reservation);
};

export const listRestaurantTableReservations = async ({ status } = {}) => {
  const normalizedStatus = status ? String(status).trim().toUpperCase() : "PENDING";
  if (!["PENDING", "CONFIRMED", "REJECTED", "CANCELLED"].includes(normalizedStatus)) throw fail("Invalid restaurant reservation status filter.");
  return RestaurantTableReservation.find({ status: normalizedStatus }).populate("table", "tableNumber capacity").populate("managedBy", "firstName lastName email").sort({ reservationDate: 1, reservationTime: 1, createdAt: -1 }).lean();
};

export const updateRestaurantTableReservation = async ({ id, actor, status, rejectionReason }) => {
  if (!["CONFIRMED", "REJECTED", "CANCELLED"].includes(status)) throw fail("Invalid restaurant reservation status.");
  const normalizedRejectionReason = String(rejectionReason || "").trim();
  if (status === "REJECTED" && normalizedRejectionReason.length < 3) throw fail("A meaningful rejection reason is required.");
  const reservation = await RestaurantTableReservation.findById(id);
  if (!reservation) throw fail("Restaurant table reservation not found.", 404);
  if (!statusTransitions[reservation.status]?.includes(status)) throw fail("This restaurant reservation cannot transition to that status.", 409);
  if (status === "CONFIRMED") {
    const conflict = await RestaurantTableReservation.exists({ _id: { $ne: id }, table: reservation.table, reservationDate: reservation.reservationDate, reservationTime: reservation.reservationTime, status: { $in: activeStatuses } });
    if (conflict) throw fail("That table is no longer available for this reservation.", 409);
  }
  reservation.status = status;
  reservation.rejectionReason = status === "REJECTED" ? normalizedRejectionReason : null;
  reservation.managedBy = actor.id;
  reservation.managedAt = new Date();
  await reservation.save();
  return reservation.populate([{ path: "table", select: "tableNumber capacity" }, { path: "managedBy", select: "firstName lastName email" }]);
};

export const getTableForReservationToken = async (token) => {
  const reservation = await RestaurantTableReservation.findOne({ publicToken: token, status: "CONFIRMED" }).select("table reservationDate reservationTime").populate("table", "tableNumber capacity isActive status publicToken").lean();
  if (!reservation?.table || !reservation.table.isActive || reservation.table.status === "OUT_OF_SERVICE") throw fail("A confirmed restaurant table reservation is required to order.", 403);
  return reservation;
};
