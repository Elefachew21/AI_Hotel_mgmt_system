import { executeIdempotently, toPlain } from "../services/idempotency.service.js";
import { assertActivePermission } from "../services/permission.service.js";
import { initializeChapa, initializeRestaurantChapa, processChapaWebhook, verifyChapaAttempt, verifyGuestChapaAttempt } from "../services/chapa.service.js";
import { emitFeatureEvent } from "../realtime/feature.events.js";
import { getGuestReservationById } from "../services/guestReservation.service.js";
import { createFolioForReservation, addRoomCharge } from "../services/folio.service.js";
import { chapaConfig } from "../config/chapa.js";
import Folio from "../models/Folio.js";
import Payment from "../models/Payment.js";
import RestaurantBill from "../models/RestaurantBill.js";
import ChapaPaymentAttempt from "../models/ChapaPaymentAttempt.js";
import { getFolioTotals } from "../services/folio.service.js";

const safeAttempt = (attempt) => {
  const value = toPlain(attempt);
  return {
    _id: value._id,
    merchantReference: value.merchantReference,
    providerTxReference: value.providerTxReference,
    chapaReference: value.chapaReference,
    amount: value.amount,
    currency: value.currency,
    environment: value.environment,
    status: value.status,
    checkoutUrl: value.checkoutUrl,
    payment: value.payment,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
};

export const initialize = async (req, res, next) => {
  try {
    assertActivePermission(req.user, "payments:create");
    const result = await executeIdempotently({
      req,
      operation: "payment.chapa.initialize",
      payload: { folioId: req.body.folioId, amount: req.body.amount ?? null },
      execute: async (idempotency) => {
        const attempt = await initializeChapa({ actor: req.user, folioId: req.body.folioId, requestedAmount: req.body.amount, idempotency });
        return { statusCode: attempt.status === "SUCCESS" ? 200 : 201, resourceId: attempt._id, body: { success: true, data: { alreadyPaid: attempt.status === "SUCCESS", paymentAttempt: safeAttempt(attempt) } } };
      },
    });
    if (!result.replay) emitFeatureEvent("folios", "payment-attempt-initialized", { eventId: `chapa-attempt:${result.resourceId}:initialized`, resourceId: result.resourceId, occurredAt: new Date().toISOString(), actorId: req.user.id });
    return res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
};

export const initializeGuest = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "guest.payment.chapa.initialize",
      payload: { reservationId: req.body.reservationId },
      execute: async (idempotency) => {
        const reservation = await getGuestReservationById({
          email: req.user.email,
          reservationId: req.body.reservationId,
        });
        const existingFolio = await Folio.findOne({ reservation: reservation._id }).select("_id").lean();
        const existingPayment = existingFolio
          ? await Payment.findOne({ folio: existingFolio._id, method: "CHAPA", status: "COMPLETED" }).sort({ createdAt: -1 }).lean()
          : null;
        if (existingPayment) {
          return { statusCode: 200, resourceId: existingPayment._id, body: { success: true, data: { alreadyPaid: true, payment: { amount: existingPayment.amount, method: existingPayment.method, paidAt: existingPayment.paidAt } } } };
        }
        if (reservation.status !== "PENDING") {
          const paymentError = new Error("This reservation is no longer awaiting payment");
          paymentError.statusCode = 409;
          throw paymentError;
        }
        if (!reservation.holdExpiresAt || new Date(reservation.holdExpiresAt) <= new Date()) {
          const paymentError = new Error("The reservation payment window has expired");
          paymentError.statusCode = 409;
          throw paymentError;
        }
        const folio = await createFolioForReservation(reservation._id, req.user.id);
        await addRoomCharge(reservation._id, req.user.id);
        const attempt = await initializeChapa({
          actor: req.user,
          folioId: folio._id,
          idempotency,
          requirePaymentPermission: false,
        });
        return { statusCode: 201, resourceId: attempt._id, body: { success: true, data: { paymentAttempt: safeAttempt(attempt) } } };
      },
    });
    return res.status(result.statusCode).json(result.body);
  } catch (error) { return next(error); }
};

export const initializeRestaurant = async (req, res, next) => {
  try {
    const result = await executeIdempotently({ req, publicScope: req.body.billToken, operation: "restaurant.payment.chapa.initialize", payload: { billToken: req.body.billToken }, execute: async (idempotency) => {
      const RestaurantBill = (await import("../models/RestaurantBill.js")).default;
      const bill = await RestaurantBill.findOne({ billToken: req.body.billToken, status: { $in: ["OPEN", "BILL_REQUESTED"] } }).select("_id").lean();
      if (!bill) { const e = new Error("Restaurant bill not found"); e.statusCode = 404; throw e; }
      const attempt = await initializeRestaurantChapa({ billId: bill._id, idempotency });
      return { statusCode: attempt.status === "SUCCESS" ? 200 : 201, resourceId: attempt._id, body: { success: true, data: { paymentAttempt: safeAttempt(attempt) } } };
    } });
    return res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
};

export const restaurantReturnStatus = async (req, res, next) => {
  try {
    const reference = req.query.reference || req.query.tx_ref || req.query.trx_ref;
    if (!reference) return res.status(400).json({ success: false, code: "MISSING_REFERENCE", message: "Payment reference is required" });
    const result = await verifyChapaAttempt(reference);
    const bill = result.attempt.restaurantBill ? await RestaurantBill.findById(result.attempt.restaurantBill).select("+billToken table").populate("table", "tableNumber").lean() : null;
    return res.status(200).json({ success: true, data: { status: result.attempt.status, paymentAttempt: safeAttempt(result.attempt), payment: result.payment ? toPlain(result.payment) : null, bill: bill ? { billToken: bill.billToken, table: bill.table } : null } });
  } catch (error) { next(error); }
};

export const groupReturnStatus = async (req, res, next) => {
  try {
    const reference = req.query.trx_ref || req.query.tx_ref || req.query.merchant_reference || req.query.reference;
    if (!reference) return res.status(400).json({ success: false, code: "MISSING_REFERENCE", message: "Payment reference is required" });
    const result = await verifyChapaAttempt(reference);
    const attempt = await (await import("../models/ChapaPaymentAttempt.js")).default
      .findById(result.attempt._id)
      .populate({ path: "folio", select: "groupReservation" })
      .lean();
    if (!attempt?.folio?.groupReservation) {
      return res.status(404).json({ success: false, code: "GROUP_PAYMENT_NOT_FOUND", message: "Group payment was not found" });
    }
    return res.status(200).json({
      success: true,
      data: {
        status: result.attempt.status,
        paymentAttempt: safeAttempt(result.attempt),
        payment: result.payment ? toPlain(result.payment) : null,
        groupId: attempt.folio.groupReservation,
      },
    });
  } catch (error) { next(error); }
};

export const staffReturnStatus = async (req, res, next) => {
  try {
    const reference = req.query.trx_ref || req.query.tx_ref || req.query.merchant_reference || req.query.reference;
    if (!reference) return res.status(400).json({ success: false, code: "MISSING_REFERENCE", message: "Payment reference is required" });
    const result = await verifyChapaAttempt(reference);
    const attempt = await ChapaPaymentAttempt.findById(result.attempt._id)
      .populate({ path: "folio", select: "_id reservation groupReservation status" })
      .lean();
    if (!attempt?.folio || attempt.guestReservationPayment || attempt.restaurantBill || attempt.folio.groupReservation) {
      return res.status(404).json({ success: false, code: "STAFF_PAYMENT_NOT_FOUND", message: "Staff folio payment was not found" });
    }
    return res.status(200).json({
      success: true,
      data: {
        status: result.attempt.status,
        paymentAttempt: safeAttempt(result.attempt),
        payment: result.payment ? toPlain(result.payment) : null,
        folio: { _id: attempt.folio._id, reservation: attempt.folio.reservation, status: attempt.folio.status },
        totals: await getFolioTotals(attempt.folio._id),
      },
    });
  } catch (error) { next(error); }
};

export const callback = async (req, res, next) => {
  try {
    const reference = req.query.trx_ref || req.query.tx_ref || req.query.merchant_reference || req.query.reference || req.body?.trx_ref || req.body?.tx_ref;
    console.info("CHAPA_PAYMENT", {
      event: "callback.received",
      hasReference: Boolean(reference),
      reference: reference || null,
      parameterNames: Object.keys(req.query || {}).sort(),
      providerStatus: req.query.status || null,
    });
    if (!reference) return res.status(400).json({ success: false, code: "MISSING_REFERENCE", message: "Payment reference is required" });
    const result = await verifyChapaAttempt(reference);
    if (result.attempt.status === "SUCCESS" && !result.replay) emitFeatureEvent("folios", "payment-confirmed", { eventId: `chapa-attempt:${result.attempt._id}:confirmed`, resourceId: result.attempt._id, occurredAt: new Date().toISOString() });
    if (result.attempt.status === "SUCCESS") return res.status(200).json({ success: true, data: { paymentAttempt: safeAttempt(result.attempt), payment: toPlain(result.payment) } });
    const statusCode = result.attempt.status === "PENDING" ? 202 : 409;
    return res.status(statusCode).json({ success: false, message: `Chapa payment is ${result.attempt.status.toLowerCase()}`, data: { paymentAttempt: safeAttempt(result.attempt) } });
  } catch (error) { next(error); }
};

export const guestReturnStatus = async (req, res, next) => {
  try {
    const reference = req.query.trx_ref || req.query.tx_ref || req.query.merchant_reference || req.query.reference;
    console.info("CHAPA_PAYMENT", {
      event: "return.received",
      hasReference: Boolean(reference),
      reference: reference || null,
      parameterNames: Object.keys(req.query || {}).sort(),
      providerStatus: req.query.status || null,
    });
    if (!reference) return res.status(400).json({ success: false, code: "MISSING_REFERENCE", message: "Payment reference is required" });
    const result = await verifyGuestChapaAttempt({ email: req.user.email, reference });
    return res.status(200).json({ success: true, data: { status: result.attempt.status, paymentAttempt: safeAttempt(result.attempt), reservation: result.reservation, payment: result.payment ? toPlain(result.payment) : null } });
  } catch (error) { return next(error); }
};

export const webhook = async (req, res, next) => {
  try {
    const result = await processChapaWebhook({
      rawBody: req.body,
      signature: req.get("x-chapa-signature"),
      alternateSignature: req.get("chapa-signature"),
    });
    if (result.payment && !result.replay) emitFeatureEvent("folios", "payment-confirmed", { eventId: `chapa-attempt:${result.attempt._id}:confirmed`, resourceId: result.attempt._id, occurredAt: new Date().toISOString() });
    return res.status(200).json({ received: true });
  } catch (error) {
      console.error("CHAPA WEBHOOK ERROR:", {
    message: error.message,
    statusCode: error.statusCode,
    stack: error.stack,
    });
    next(error);
  }
};
