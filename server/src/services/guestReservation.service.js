import mongoose from "mongoose";
import Customer from "../models/Customer.js";
import Reservation from "../models/Reservation.js";
import Folio from "../models/Folio.js";
import Payment from "../models/Payment.js";
import ChapaPaymentAttempt from "../models/ChapaPaymentAttempt.js";
import { getFolioTotals } from "./folio.service.js";
import { recordAuditEvent } from "./auditLog.service.js";

const withPaymentStatus = async (reservations) => {
  const values = Array.isArray(reservations) ? reservations : [reservations];
  const folios = await Folio.find({ reservation: { $in: values.map((value) => value._id) } }).select("_id reservation status").lean();
  const folioIds = folios.map((folio) => folio._id);
  const [payments, attempts, totals] = await Promise.all([
    folioIds.length ? Payment.find({ folio: { $in: folioIds }, status: "COMPLETED" }).select("folio amount method transactionReference paidAt createdAt").sort({ createdAt: -1 }).lean() : [],
    folioIds.length ? ChapaPaymentAttempt.find({ folio: { $in: folioIds }, guestReservationPayment: true }).select("folio merchantReference chapaReference amount status payment updatedAt").sort({ updatedAt: -1 }).lean() : [],
    Promise.all(folioIds.map((folioId) => getFolioTotals(folioId))),
  ]);
  const folioByReservation = new Map(folios.map((folio) => [String(folio.reservation), folio]));
  const paymentByFolio = new Map();
  for (const payment of payments) if (!paymentByFolio.has(String(payment.folio))) paymentByFolio.set(String(payment.folio), payment);
  const attemptByFolio = new Map();
  for (const attempt of attempts) if (!attemptByFolio.has(String(attempt.folio))) attemptByFolio.set(String(attempt.folio), attempt);
  const totalsByFolio = new Map(folioIds.map((folioId, index) => [String(folioId), totals[index]]));
  return values.map((value) => {
    const folioId = folioByReservation.get(String(value._id))?._id;
    const key = String(folioId);
    const payment = paymentByFolio.get(key);
    const attempt = attemptByFolio.get(key);
    const folioTotals = totalsByFolio.get(key);
    const totalCharges = folioTotals?.totalCharges ?? value.totalAmount ?? 0;
    const totalPaid = folioTotals?.totalPaid ?? 0;
    const balanceDue = folioTotals?.balanceDue ?? totalCharges;
    const paymentStatus = !folioId ? "PENDING" : balanceDue <= 0 ? "PAID" : totalPaid > 0 ? "PARTIAL" : attempt?.status || "PENDING";
    return {
      ...value,
      paymentStatus,
      totalCharges,
      amountPaid: totalPaid,
      balanceDue,
      payment: payment ? { amount: payment.amount, method: payment.method, transactionReference: payment.transactionReference, paidAt: payment.paidAt, createdAt: payment.createdAt } : null,
      paymentAttempt: attempt ? { merchantReference: attempt.merchantReference, chapaReference: attempt.chapaReference, amount: attempt.amount, status: attempt.status, payment: attempt.payment } : null,
    };
  });
};

const error = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const projection = "reservationNumber customer room groupReservation billingMode checkInDate checkOutDate numberOfGuests pricePerNight totalAmount baseAmount taxAmount serviceChargeAmount pricingTaxRate pricingServiceChargeRate pricingCurrency status holdExpiresAt specialRequests createdAt updatedAt checkedInAt checkedOutAt";
const guestCustomerIds = async (email) => {
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!normalizedEmail) return [];
  const customers = await Customer.find({ email: normalizedEmail }).select("_id").lean();
  // Customer currently has no User reference. Refuse ambiguous email matches rather
  // than risking exposure if staff data contains duplicate customer emails.
  if (customers.length !== 1) return [];
  return customers.map(({ _id }) => _id);
};
const populate = (query) => query.select(projection)
  .populate("customer", "firstName lastName email phone")
  .populate({ path: "room", select: "roomNumber roomType roomTypeRef floor capacity", populate: { path: "roomTypeRef", select: "name code currency" } })
  .populate("groupReservation", "groupNumber name status billingMode").lean();

export const listGuestReservations = async ({ email, page = 1, limit = 25 } = {}) => {
  const currentPage = Math.max(1, Number.parseInt(page, 10) || 1);
  const pageSize = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100);
  const customerIds = await guestCustomerIds(email);
  const filter = { customer: { $in: customerIds } };
  const [reservations, totalReservations] = await Promise.all([
    populate(Reservation.find(filter).sort({ checkInDate: 1, createdAt: -1, _id: -1 }).skip((currentPage - 1) * pageSize).limit(pageSize)),
    customerIds.length ? Reservation.countDocuments(filter) : 0,
  ]);
  return { reservations: await withPaymentStatus(reservations), pagination: { totalReservations, currentPage, pageSize, totalPages: Math.ceil(totalReservations / pageSize), hasNextPage: currentPage * pageSize < totalReservations, hasPreviousPage: currentPage > 1 } };
};

export const getGuestReservationById = async ({ email, reservationId } = {}) => {
  if (!mongoose.isValidObjectId(reservationId)) throw error("Reservation not found.", 404);
  const customerIds = await guestCustomerIds(email);
  const reservation = await populate(Reservation.findOne({ _id: reservationId, customer: { $in: customerIds } }));
  if (!reservation) throw error("Reservation not found.", 404);
  return (await withPaymentStatus(reservation))[0];
};

export const cancelGuestReservation = async ({ email, reservationId, requestId = null } = {}) => {
  if (!mongoose.isValidObjectId(reservationId)) throw error("Reservation not found.", 404);
  const customerIds = await guestCustomerIds(email);
  if (!customerIds.length) throw error("Reservation not found.", 404);
  const session = await mongoose.startSession();
  try {
    let cancelled;
    await session.withTransaction(async () => {
      const reservation = await Reservation.findOne({ _id: reservationId, customer: { $in: customerIds } }).session(session);
      if (!reservation) throw error("Reservation not found.", 404);
      if (reservation.status !== "PENDING" || !reservation.holdExpiresAt || reservation.holdExpiresAt <= new Date()) {
        const conflict = new Error("Only an active pending reservation can be cancelled");
        conflict.statusCode = 409;
        throw conflict;
      }
      const folio = await Folio.findOne({ reservation: reservation._id }).session(session);
      if (folio && await Payment.exists({ folio: folio._id, status: "COMPLETED" }).session(session)) {
        const paid = new Error("A reservation with a completed payment must be handled by hotel staff");
        paid.statusCode = 409;
        throw paid;
      }
      const updated = await Reservation.findOneAndUpdate(
        { _id: reservation._id, status: "PENDING", holdExpiresAt: { $gt: new Date() } },
        { $set: { status: "CANCELLED", holdExpiresAt: null } },
        { new: true, session },
      );
      if (!updated) throw error("The reservation changed; refresh and try again", 409);
      cancelled = updated;
      await recordAuditEvent({
        actor: null,
        actorRole: "GUEST",
        action: "GUEST_RESERVATION_CANCELLED",
        resourceType: "Reservation",
        resourceId: reservation._id,
        requestId,
        details: { customerId: reservation.customer, roomId: reservation.room },
        session,
      });
    });
    return getGuestReservationById({ email, reservationId: cancelled._id });
  } finally {
    await session.endSession();
  }
};
