import mongoose from "mongoose";
import Payment from "../models/Payment.js";
import Folio from "../models/Folio.js";
import Reservation from "../models/Reservation.js";
import GroupReservation from "../models/GroupReservation.js";
import { getFolioTotals } from "./folio.service.js";
import { assertActivePermission } from "./permission.service.js";
import { recordAuditEvent } from "./auditLog.service.js";
import OperationalSettings from "../models/OperationalSettings.js";
import RestaurantBill from "../models/RestaurantBill.js";
import FoodOrder from "../models/FoodOrder.js";

export const assertPaymentFolioOwnership = async (folio, session = null) => {
  const hasReservation = folio?.reservation != null;
  const hasGroupReservation = folio?.groupReservation != null;

  if (hasReservation === hasGroupReservation) {
    const ownershipError = new Error("Folio must belong to exactly one reservation or group reservation");
    ownershipError.statusCode = 409;
    throw ownershipError;
  }

  if (hasReservation) {
    const reservation = await Reservation.findById(folio.reservation).session(session);
    if (!reservation) {
      const ownershipError = new Error("Folio reservation owner was not found");
      ownershipError.statusCode = 409;
      throw ownershipError;
    }
    return;
  }

  const group = await GroupReservation.findById(folio.groupReservation).session(session);
  if (!group || String(group.masterFolio) !== String(folio._id)) {
    const ownershipError = new Error("Folio is not the registered Master Folio for its group");
    ownershipError.statusCode = 409;
    throw ownershipError;
  }
};

const recordPaymentCore = async ({
  actor,
  folioId,
  amount,
  method,
  transactionReference,
  notes,
  idempotency = null,
  providerReference = null,
  providerConfirmation = false,
  restaurantBillId = null,
}) => {
  if (!providerConfirmation) assertActivePermission(actor, "payments:create");
  if (!Number.isFinite(amount) || amount <= 0) {
    const error = new Error("Payment amount must be greater than zero");
    error.statusCode = 400;
    throw error;
  }
  const effectiveTransactionReference = transactionReference ||
    (method === "CASH" ? `CASH-${new mongoose.Types.ObjectId()}` : transactionReference);

  const session = await mongoose.startSession();
  let paymentId;

  try {
    await session.withTransaction(async () => {
      const folio = await Folio.findById(folioId).session(session);

      if (idempotency?.keyHash) {
        const existing = await Payment.findOne({
          idempotencyScope: idempotency.scope,
          idempotencyKeyHash: idempotency.keyHash,
        }).session(session);
        if (existing) {
          paymentId = existing._id;
          return;
        }
      }

      if (!folio && !restaurantBillId) {
        const error = new Error("Folio not found");
        error.statusCode = 404;
        throw error;
      }

      if (folio) await assertPaymentFolioOwnership(folio, session);

      if (effectiveTransactionReference) {
        const existingReference = await Payment.findOne({ transactionReference: effectiveTransactionReference }).session(session);
        if (existingReference) {
          const sameOwner = folio
            ? String(existingReference.folio) === String(folio._id)
            : String(existingReference.restaurantBill) === String(restaurantBillId);
          if (!sameOwner) {
            const error = new Error("Transaction reference is already linked to another payment owner");
            error.statusCode = 409;
            throw error;
          }
          paymentId = existingReference._id;
          return;
        }
      }

      if (folio && folio.status !== "OPEN") {
        const error = new Error("Cannot record payment on a closed folio");
        error.statusCode = 409;
        throw error;
      }

      const restaurantBill = restaurantBillId ? await mongoose.model("RestaurantBill").findById(restaurantBillId).session(session) : null;
      if (restaurantBillId && !restaurantBill) { const e = new Error("Restaurant bill not found"); e.statusCode = 404; throw e; }
      const totals = folio ? await getFolioTotals(folioId, session) : await (async () => { const orders = await mongoose.model("FoodOrder").find({ session: restaurantBill.session, status: { $ne: "CANCELLED" } }).select("totalAmount").session(session).lean(); const payments = await Payment.find({ restaurantBill: restaurantBillId, status: "COMPLETED" }).select("amount").session(session).lean(); return { balanceDue: Math.max(0, orders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0) - payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0)) }; })();
      if (amount > totals.balanceDue) {
        const error = new Error(
          `Payment exceeds the outstanding balance of ${totals.balanceDue}`,
        );
        error.statusCode = 400;
        throw error;
      }

      // The conditional sequence update serializes concurrent payments for this folio.
      const expectedSequence = folio && Number.isInteger(folio.paymentSequence)
        ? folio.paymentSequence
        : 0;
      const lockedFolio = folio && await Folio.findOneAndUpdate(
        {
          _id: folio._id,
          status: "OPEN",
          $or: [
            { paymentSequence: expectedSequence },
            { paymentSequence: { $exists: false } },
          ],
        },
        { $inc: { paymentSequence: 1 } },
        { new: true, session },
      );
      if (folio && !lockedFolio) {
        const error = new Error("The folio changed; retry the payment");
        error.statusCode = 409;
        throw error;
      }
      if (restaurantBill) {
        const lockedBill = await mongoose.model("RestaurantBill").findOneAndUpdate({ _id: restaurantBill._id, status: { $in: ["OPEN", "BILL_REQUESTED"] }, paymentSequence: restaurantBill.paymentSequence || 0 }, { $inc: { paymentSequence: 1 } }, { new: true, session });
        if (!lockedBill) { const e = new Error("The restaurant bill changed; retry the payment"); e.statusCode = 409; throw e; }
      }

      const [payment] = await Payment.create(
        [
          {
            folio: folioId || null,
            restaurantBill: restaurantBillId || null,
            amount,
            method,
            transactionReference: effectiveTransactionReference,
            notes,
            receivedBy: actor?.id || null,
            status: "COMPLETED",
            idempotencyScope: idempotency?.scope ?? null,
            idempotencyKeyHash: idempotency?.keyHash ?? null,
            idempotencyRequestHash: idempotency?.requestHash ?? null,
          },
        ],
        { session },
      );
      paymentId = payment._id;
      if (restaurantBill) {
        restaurantBill.paidAmount = Number(restaurantBill.paidAmount || 0) + amount;
      }
      await recordAuditEvent({
        actor: actor?.id || null,
        actorRole: actor?.roleRef?.name || actor?.role || (providerConfirmation ? "CHAPA" : null),
        action: "PAYMENT_RECORDED",
        resourceType: "Payment",
        resourceId: payment._id,
        details: { folioId, amount, method, providerReference },
        session,
      });
    });

    return Payment.findById(paymentId);
  } finally {
    await session.endSession();
  }
};

export const recordPayment = (args) => recordPaymentCore(args);

export const recordProviderPayment = ({ folioId, amount, transactionReference, providerReference }) =>
  recordPaymentCore({
    folioId,
    amount,
    method: "CHAPA",
    transactionReference,
    providerReference,
    providerConfirmation: true,
  });

export const recordRestaurantProviderPayment = ({ restaurantBillId, amount, transactionReference, providerReference }) =>
  recordPaymentCore({ restaurantBillId, amount, method: "CHAPA", transactionReference, providerReference, providerConfirmation: true });

const alternativeError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const restaurantBalance = async (billId, session) => { const bill = await RestaurantBill.findById(billId).session(session); if (!bill) throw alternativeError("Restaurant bill not found", 404); const orders = await FoodOrder.find({ session: bill.session, status: { $ne: "CANCELLED" } }).select("totalAmount").session(session).lean(); const payments = await Payment.find({ restaurantBill: billId, status: "COMPLETED" }).select("amount").session(session).lean(); return { bill, balanceDue: Math.max(0, orders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0) - payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0)) }; };
const assertAlternativeConfigured = async (method) => { const settings = await OperationalSettings.findOne().lean(); if (method === "CASH" && settings?.cashEnabled === false) throw alternativeError("Cash payment is currently unavailable", 409); if (method === "CBE_TRANSFER" && (settings?.cbeTransferEnabled !== true || !settings?.cbeAccountNumber)) throw alternativeError("CBE bank transfer is currently unavailable", 409); };

export const submitAlternativePayment = async ({ actor, reservationId = null, restaurantBillToken = null, method, amount, transactionReference = null, proofReference = null, notes = null, idempotency = null }) => {
  if (!["CASH", "CBE_TRANSFER"].includes(method)) throw alternativeError("Unsupported alternative payment method"); await assertAlternativeConfigured(method); if (method === "CBE_TRANSFER" && !String(transactionReference || "").trim()) throw alternativeError("A CBE transaction reference is required");
  // The requested amount is only a legacy input; the payable amount is replaced
  // with the server-calculated outstanding balance after the folio is loaded.
  let numericAmount = Number(amount);
  if (reservationId) {
    const reservationPricing = await Reservation.findById(reservationId).select('totalAmount').lean();
    if (reservationPricing) numericAmount = Number(reservationPricing.totalAmount);
  }
  const session = await mongoose.startSession(); let paymentId;
  try {
    await session.withTransaction(async () => {
      let folioId = null;
      let restaurantBillId = null;
      let balanceDue;

      if (reservationId) {
        const reservation = await Reservation.findById(reservationId)
          .populate("customer", "email")
          .session(session);
        if (
          !reservation ||
          actor?.role !== "GUEST" ||
          String(reservation.customer?.email || "").toLowerCase() !==
            String(actor.email || "").toLowerCase()
        )
          throw alternativeError(
            "Reservation payment is not available for this account",
            403,
          );
        if (reservation.status !== "PENDING")
          throw alternativeError(
            "This reservation is no longer awaiting payment",
            409,
          );
        if (!reservation.holdExpiresAt || new Date(reservation.holdExpiresAt) <= new Date())
          throw alternativeError("The reservation payment window has expired", 409);
        const folio = await (await import("./folio.service.js")).createFolioForReservation(
          reservation._id,
          actor.id,
          session,
        );
        await (await import("./folio.service.js")).addRoomCharge(
          reservation._id,
          actor.id,
          session,
        );
        folioId = folio._id;
        balanceDue = (await getFolioTotals(folioId, session)).balanceDue;
      } else {
        const result = await RestaurantBill.findOne({
          billToken: restaurantBillToken,
          status: { $in: ["OPEN", "BILL_REQUESTED"] },
        }).session(session);
        if (!result) throw alternativeError("Restaurant bill not found", 404);
        restaurantBillId = result._id;
        balanceDue = (await restaurantBalance(result._id, session)).balanceDue;
      }

      if (!Number.isFinite(numericAmount) || numericAmount <= 0)
        throw alternativeError("Payment amount must be greater than zero");
      if (numericAmount > balanceDue)
        throw alternativeError(`Payment exceeds the outstanding balance of ${balanceDue}`);

      const ownerFilter = folioId
        ? { folio: folioId }
        : { restaurantBill: restaurantBillId };
      const existingPending = await Payment.findOne({
        ...ownerFilter,
        status: "PENDING",
      }).session(session);
      if (existingPending) {
        paymentId = existingPending._id;
        return;
      }
      if (idempotency?.keyHash) {
        const existing = await Payment.findOne({
          idempotencyScope: idempotency.scope,
          idempotencyKeyHash: idempotency.keyHash,
        }).session(session);
        if (existing) {
          paymentId = existing._id;
          return;
        }
      }

      const normalizedReference = String(transactionReference || "").trim();
      const paymentReference =
        normalizedReference ||
        (method === "CASH" ? `CASH-${new mongoose.Types.ObjectId()}` : undefined);
      const [payment] = await Payment.create(
        [
          {
            folio: folioId,
            restaurantBill: restaurantBillId,
            amount: numericAmount,
            method,
            ...(paymentReference
              ? { transactionReference: paymentReference }
              : {}),
            ...(String(proofReference || "").trim()
              ? { proofReference: String(proofReference).trim() }
              : {}),
            ...(String(notes || "").trim() ? { notes: String(notes).trim() } : {}),
            status: "PENDING",
            idempotencyScope: idempotency?.scope ?? null,
            idempotencyKeyHash: idempotency?.keyHash ?? null,
            idempotencyRequestHash: idempotency?.requestHash ?? null,
          },
        ],
        { session },
      );
      paymentId = payment._id;
      await recordAuditEvent({
        actor: actor?.id || null,
        actorRole: actor?.role || "GUEST",
        action: "ALTERNATIVE_PAYMENT_SUBMITTED",
        resourceType: "Payment",
        resourceId: payment._id,
        details: { method, amount: numericAmount, folioId, restaurantBillId },
        session,
      });
    });
    return Payment.findById(paymentId);
  } finally {
    await session.endSession();
  }
};

export const listPendingAlternativePayments = async ({ actor }) => { assertActivePermission(actor, "payments:create"); return Payment.find({ method: { $in: ["CASH", "CBE_TRANSFER"] }, status: "PENDING" }).populate("folio", "reservation groupReservation").populate("restaurantBill", "billToken table").populate("verifiedBy", "firstName lastName email").sort({ createdAt: 1 }).lean(); };
export const verifyAlternativePayment = async ({ actor, paymentId, decision, rejectionReason = null, idempotency = null }) => { assertActivePermission(actor, "payments:create"); if (!["APPROVE", "REJECT"].includes(decision)) throw alternativeError("Invalid payment verification decision"); const session = await mongoose.startSession(); try { let result; await session.withTransaction(async () => { const payment = await Payment.findById(paymentId).session(session); if (!payment) throw alternativeError("Payment not found", 404); if (payment.status !== "PENDING") throw alternativeError("This payment has already been verified", 409); if (decision === "REJECT") { if (!String(rejectionReason || "").trim()) throw alternativeError("A rejection reason is required"); payment.status = "REJECTED"; payment.rejectionReason = String(rejectionReason).trim(); payment.verifiedBy = actor.id; payment.verifiedAt = new Date(); await payment.save({ session }); result = payment; await recordAuditEvent({ actor: actor.id, actorRole: actor.roleRef?.name || actor.role, action: "ALTERNATIVE_PAYMENT_REJECTED", resourceType: "Payment", resourceId: payment._id, details: { reason: payment.rejectionReason }, session }); return; } const balance = payment.folio ? (await getFolioTotals(payment.folio, session)).balanceDue : (await restaurantBalance(payment.restaurantBill, session)).balanceDue; if (payment.amount > balance) throw alternativeError("Payment amount no longer matches the outstanding balance", 409); const locked = await Payment.findOneAndUpdate({ _id: payment._id, status: "PENDING" }, { $set: { status: "COMPLETED", receivedBy: actor.id, verifiedBy: actor.id, verifiedAt: new Date(), paidAt: new Date() } }, { new: true, session }); if (!locked) throw alternativeError("Payment changed during verification; retry", 409); if (payment.restaurantBill) await RestaurantBill.findByIdAndUpdate(payment.restaurantBill, { $inc: { paidAmount: payment.amount } }, { session }); result = locked; await recordAuditEvent({ actor: actor.id, actorRole: actor.roleRef?.name || actor.role, action: "ALTERNATIVE_PAYMENT_VERIFIED", resourceType: "Payment", resourceId: payment._id, details: { method: payment.method, amount: payment.amount }, session }); }); return result; } finally { await session.endSession(); } };
