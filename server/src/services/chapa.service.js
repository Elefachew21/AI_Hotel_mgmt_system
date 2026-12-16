import crypto from "node:crypto";
import mongoose from "mongoose";
import ChapaPaymentAttempt from "../models/ChapaPaymentAttempt.js";
import Folio from "../models/Folio.js";
import Reservation from "../models/Reservation.js";
import { assertActivePermission } from "./permission.service.js";
import { recordAuditEvent } from "./auditLog.service.js";
import { getFolioTotals } from "./folio.service.js";
import {
  assertPaymentFolioOwnership,
  recordProviderPayment,
  recordRestaurantProviderPayment,
} from "./payment.service.js";
import { getRestaurantBillTotals } from "./restaurantBill.service.js";
import { chapaConfig } from "../config/chapa.js";
import { getGuestReservationById } from "./guestReservation.service.js";
import {
  extractCheckoutUrl,
  extractProviderTransactionReference,
  extractVerificationData,
  initializeChapaPayment,
  verifyChapaPayment,
} from "./chapa.provider.js";

const error = (message, statusCode, code) =>
  Object.assign(new Error(message), { statusCode, ...(code ? { code } : {}) });

const diagnostic = (event, details = {}) => {
  console.info("CHAPA_PAYMENT", { event, ...details });
};

const toMinorUnits = (amount) => {
  return Math.round((Number(amount) + Number.EPSILON) * 100);
};

const merchantReference = () =>
  `CHP${Date.now().toString(36)}${crypto.randomBytes(4).toString("hex")}`.slice(
    0,
    20,
  );

export const normalizeChapaPhone = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  if (/^0[79]\d{8}$/.test(digits)) return digits;
  if (/^[79]\d{8}$/.test(digits)) return `0${digits}`;
  if (/^251[79]\d{8}$/.test(digits)) return `0${digits.slice(3)}`;
  return null;
};

const customerDetails = (customer) => ({
  first_name: customer?.firstName || "Guest",
  last_name: customer?.lastName || "Guest",
  ...(customer?.email ? { email: customer.email } : {}),
  ...(normalizeChapaPhone(customer?.phone)
    ? { phone_number: normalizeChapaPhone(customer.phone) }
    : {}),
});

const normalizeVerificationStatus = (value) => {
  const status = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

  if (["success", "successful", "completed"].includes(status)) {
    return "SUCCESS";
  }

  if (
    [
      "failed",
      "failure",
      "error",
      "declined",
      "rejected",
      "failed/cancelled",
      "failed/canceled",
    ].includes(status)
  ) {
    return "FAILED";
  }

  if (["cancelled", "canceled", "cancel"].includes(status)) {
    return "CANCELLED";
  }

  if (["incomplete", "incomplete_payment"].includes(status)) {
    return "INCOMPLETE";
  }

  if (["blocked", "blocked_payment"].includes(status)) {
    return "BLOCKED";
  }

  if (
    ["auth_needed", "authorization_required", "requires_action"].includes(
      status,
    )
  ) {
    return "AUTH_NEEDED";
  }

  return "PENDING";
};

const assertVerificationMetadata = (attempt, verified) => {
  const verifiedAmount = Number(verified.amount);
  if (
    !Number.isFinite(verifiedAmount) ||
    toMinorUnits(verifiedAmount) !== attempt.amountMinor
  )
    throw error("Chapa payment amount does not match the payment attempt", 409, "PAYMENT_AMOUNT_MISMATCH");
  if (String(verified.currency).toUpperCase() !== attempt.currency)
    throw error(
      "Chapa payment currency does not match the payment attempt",
      409,
      "PAYMENT_CURRENCY_MISMATCH",
    );
  if (verified.tx_ref !== attempt.merchantReference)
    throw error(
      "Chapa transaction reference does not match the payment attempt",
      409,
      "PAYMENT_TX_REF_MISMATCH",
    );
  if (
    verified.mode &&
    String(verified.mode).toLowerCase() !== attempt.environment
  )
    throw error(
      "Chapa payment environment does not match the payment attempt",
      409,
      "PAYMENT_ENVIRONMENT_MISMATCH",
    );
};

const assertSuccessfulVerification = (attempt, verified) => {
  assertVerificationMetadata(attempt, verified);
  if (normalizeVerificationStatus(verified.status) !== "SUCCESS")
    throw error("Chapa payment has not succeeded", 409, "PAYMENT_NOT_SUCCESSFUL");
};

export const initializeChapa = async ({
  actor,
  folioId,
  requestedAmount,
  idempotency,
  requirePaymentPermission = true,
}) => {
  if (requirePaymentPermission) assertActivePermission(actor, "payments:create");
  const folio = await Folio.findById(folioId).populate("customer");
  if (!folio) throw error("Folio not found", 404);
  await assertPaymentFolioOwnership(folio);
  if (folio.status !== "OPEN")
    throw error("Cannot initialize payment for a closed folio", 409);
  const totals = await getFolioTotals(folioId);
  const amount = Number(
    (requestedAmount === undefined
      ? totals.balanceDue
      : Number(requestedAmount)
    ).toFixed(2),
  );
  if (!Number.isFinite(amount) || amount <= 0 || amount > totals.balanceDue)
    throw error(
      "Payment amount is invalid or exceeds the outstanding balance",
      400,
    );
  const amountMinor = toMinorUnits(amount);
  if (amountMinor < 100)
    throw error("Chapa requires a minimum payment of 100 minor units", 400);

  diagnostic("initialization.request", {
    folioId: String(folio._id),
    amount,
    currency: "ETB",
    environment: chapaConfig.environment,
    guestReservationPayment: !requirePaymentPermission,
  });

  let attempt = await ChapaPaymentAttempt.findOne({
    idempotencyScope: idempotency.scope,
    idempotencyKeyHash: idempotency.keyHash,
  });
  if (!attempt && !requirePaymentPermission) {
    attempt = await ChapaPaymentAttempt.findOne({
      folio: folio._id,
      guestReservationPayment: true,
      status: "SUCCESS",
    }).sort({ updatedAt: -1 });
  }
  if (!attempt && !requirePaymentPermission) {
    attempt = await ChapaPaymentAttempt.findOne({
      folio: folio._id,
      guestReservationPayment: true,
      active: true,
    }).sort({ createdAt: -1 });
    if (attempt?.status === "INITIALIZING") {
      throw error("A payment checkout is already being initialized; please try again shortly", 409);
    }
  }
  if (attempt) {
    if (attempt.idempotencyRequestHash !== idempotency.requestHash)
      throw error(
        "Idempotency-Key was already used with a different request payload",
        409,
      );
    if (attempt.status === "SUCCESS") return attempt;
  } else {
    try {
      attempt = await ChapaPaymentAttempt.create({
        folio: folio._id,
        guestReservationPayment: !requirePaymentPermission,
        initiatedBy: actor.id,
        merchantReference: merchantReference(),
        amount,
        amountMinor,
        currency: "ETB",
        environment: chapaConfig.environment,
        status: "INITIALIZING",
        idempotencyScope: idempotency.scope,
        idempotencyKeyHash: idempotency.keyHash,
        idempotencyRequestHash: idempotency.requestHash,
      });
    } catch (creationError) {
      if (creationError.code !== 11000) throw creationError;
      attempt = await ChapaPaymentAttempt.findOne({ idempotencyScope: idempotency.scope, idempotencyKeyHash: idempotency.keyHash })
        || (!requirePaymentPermission ? await ChapaPaymentAttempt.findOne({ folio: folio._id, guestReservationPayment: true, active: true }).sort({ createdAt: -1 }) : null);
      if (!attempt) throw creationError;
      if (attempt.status === "INITIALIZING" && !attempt.checkoutUrl) {
        throw error("A payment checkout is already being initialized; please try again shortly", 409);
      }
    }
  }

  if (
    !attempt.checkoutUrl ||
    ["FAILED", "INITIALIZING"].includes(attempt.status)
  ) {
    try {
      const providerResponse = await initializeChapaPayment({
        amount: attempt.amount,
        merchantReference: attempt.merchantReference,
        customer: customerDetails(folio.customer),
        meta: {
          folio_id: folio._id.toString(),
          merchant_reference: attempt.merchantReference,
        },
        returnPath: requirePaymentPermission
          ? (folio.groupReservation
            ? "/group-payment/chapa/return"
            : "/staff-payment/chapa/return")
          : null,
      });
      const providerTxReference = extractProviderTransactionReference(providerResponse);
      if (providerTxReference && providerTxReference !== attempt.merchantReference) {
        attempt.providerTxReference = providerTxReference;
        attempt.status = "FAILED";
        attempt.active = false;
        attempt.lastProviderMessage = "Provider returned a transaction reference different from the merchant reference";
        await attempt.save();
        diagnostic("reference.mismatch", {
          attemptId: String(attempt._id),
          merchantReference: attempt.merchantReference,
          providerTxReference,
        });
        throw error("Chapa returned a different merchant transaction reference", 502, "CHAPA_TX_REF_MISMATCH");
      }
      const checkoutUrl = extractCheckoutUrl(providerResponse);
      if (!checkoutUrl) throw error("Chapa did not return a checkout URL", 502);
      attempt.checkoutUrl = checkoutUrl;
      attempt.status = "PENDING";
      attempt.lastProviderMessage = null;
      await attempt.save();
      diagnostic("initialization.success", {
        attemptId: String(attempt._id),
        merchantReference: attempt.merchantReference,
        callbackConfigured: Boolean(chapaConfig.callbackUrl),
        returnConfigured: Boolean(chapaConfig.frontendReturnUrl),
      });
      await recordAuditEvent({
        actor: actor.id,
        actorRole: actor.roleRef?.name || actor.role,
        action: "CHAPA_PAYMENT_INITIALIZED",
        resourceType: "ChapaPaymentAttempt",
        resourceId: attempt._id,
        details: {
          folioId: folio._id,
          amount,
          environment: attempt.environment,
        },
      });
    } catch (providerFailure) {
      attempt.status = "FAILED";
      attempt.active = false;
      attempt.lastProviderMessage = providerFailure.message.slice(0, 500);
      await attempt.save();
      diagnostic("initialization.failure", {
        attemptId: String(attempt._id),
        merchantReference: attempt.merchantReference,
        statusCode: providerFailure.statusCode || 500,
      });
      throw providerFailure;
    }
  }
  return attempt;
};

export const initializeRestaurantChapa = async ({ billId, idempotency }) => {
  const { bill, balanceDue } = await getRestaurantBillTotals(billId);
  if (balanceDue <= 0) throw error("Restaurant bill has no outstanding balance", 409, "RESTAURANT_BILL_PAID");
  let attempt = await ChapaPaymentAttempt.findOne({ idempotencyScope: idempotency.scope, idempotencyKeyHash: idempotency.keyHash });
  if (!attempt) attempt = await ChapaPaymentAttempt.findOne({ restaurantBill: bill._id, active: true }).sort({ createdAt: -1 });
  if (!attempt) {
    attempt = await ChapaPaymentAttempt.create({ restaurantBill: bill._id, guestReservationPayment: false, initiatedBy: null, merchantReference: merchantReference(), amount: Number(balanceDue.toFixed(2)), amountMinor: toMinorUnits(balanceDue), currency: "ETB", environment: chapaConfig.environment, status: "INITIALIZING", idempotencyScope: idempotency.scope, idempotencyKeyHash: idempotency.keyHash, idempotencyRequestHash: idempotency.requestHash });
  }
  if (attempt.status === "SUCCESS") return attempt;
  if (!attempt.checkoutUrl || attempt.status === "INITIALIZING") {
    const providerResponse = await initializeChapaPayment({ amount: attempt.amount, merchantReference: attempt.merchantReference, customer: { first_name: "Restaurant", last_name: "Guest" }, meta: { restaurant_bill_id: String(bill._id), merchant_reference: attempt.merchantReference }, returnPath: "/restaurant/payment/chapa/return" });
    const providerTxReference = extractProviderTransactionReference(providerResponse);
    if (providerTxReference && providerTxReference !== attempt.merchantReference) throw error("Chapa returned a different merchant transaction reference", 502, "CHAPA_TX_REF_MISMATCH");
    attempt.checkoutUrl = extractCheckoutUrl(providerResponse);
    if (!attempt.checkoutUrl) throw error("Chapa did not return a checkout URL", 502, "CHAPA_CHECKOUT_URL_MISSING");
    attempt.status = "PENDING";
    await attempt.save();
  }
  return attempt;
};

export const confirmChapaAttempt = async ({ attempt, verification }) => {
  const verified = extractVerificationData(verification);
  assertSuccessfulVerification(attempt, verified);
  if (attempt.restaurantBill) {
    const chapaReference = verified.reference || attempt.chapaReference || null;
    const payment = await recordRestaurantProviderPayment({ restaurantBillId: attempt.restaurantBill, amount: attempt.amount, transactionReference: attempt.merchantReference, providerReference: chapaReference });
    const updated = await ChapaPaymentAttempt.findOneAndUpdate({ _id: attempt._id, status: { $ne: "SUCCESS" } }, { $set: { status: "SUCCESS", active: false, chapaReference, payment: payment._id, lastWebhookEvent: "payment.success" } }, { new: true });
    return { attempt: updated || (await ChapaPaymentAttempt.findById(attempt._id)), payment, replay: !updated };
  }
  const folio = await Folio.findById(attempt.folio).select("reservation").lean();
  if (!attempt.guestReservationPayment) {
    const chapaReference = verified.reference || attempt.chapaReference || null;
    const payment = await recordProviderPayment({ folioId: attempt.folio, amount: attempt.amount, transactionReference: attempt.merchantReference, providerReference: chapaReference });
    const updated = await ChapaPaymentAttempt.findOneAndUpdate({ _id: attempt._id, status: { $ne: "SUCCESS" } }, { $set: { status: "SUCCESS", active: false, chapaReference, payment: payment._id, lastWebhookEvent: "payment.success" } }, { new: true });
    return { attempt: updated || (await ChapaPaymentAttempt.findById(attempt._id)), payment, replay: !updated };
  }
  const pendingReservation = folio?.reservation
    ? await Reservation.findOne({
        _id: folio.reservation,
        status: "PENDING",
        holdExpiresAt: { $ne: null, $gt: new Date() },
      }).select("_id")
    : null;
  if (folio?.reservation && !pendingReservation) {
    const reservation = await Reservation.findById(folio.reservation).select("status holdExpiresAt").lean();
    if (reservation?.status === "EXPIRED" || reservation?.holdExpiresAt <= new Date()) {
      diagnostic("reservation.expired_after_verified_payment", {
        attemptId: String(attempt._id),
        merchantReference: attempt.merchantReference,
        reservationId: String(folio.reservation),
        reservationStatus: reservation?.status || "missing",
      });
    }
  }
  const chapaReference = verified.reference || attempt.chapaReference || null;
  let payment;
  try {
    payment = await recordProviderPayment({
      folioId: attempt.folio,
      amount: attempt.amount,
      transactionReference: attempt.merchantReference,
      providerReference: chapaReference,
    });
  } catch (persistenceError) {
    diagnostic("persistence.failure", {
      attemptId: String(attempt._id),
      merchantReference: attempt.merchantReference,
      statusCode: persistenceError.statusCode || 500,
    });
    throw persistenceError;
  }
  const updated = await ChapaPaymentAttempt.findOneAndUpdate(
    { _id: attempt._id, status: { $ne: "SUCCESS" } },
    {
      $set: {
        status: "SUCCESS",
        active: false,
        chapaReference,
        payment: payment._id,
        lastWebhookEvent: "payment.success",
      },
    },
    { new: true },
  );
  if (pendingReservation) {
    const synchronized = await Reservation.findOneAndUpdate(
      { _id: pendingReservation._id, status: "PENDING", holdExpiresAt: { $gt: new Date() } },
      { $set: { status: "CONFIRMED", holdExpiresAt: null } },
      { new: true },
    );
    if (!synchronized) {
      const current = await Reservation.findById(pendingReservation._id).select("status").lean();
      if (current?.status !== "CONFIRMED") {
        diagnostic("reservation.synchronization_failure", {
          attemptId: String(attempt._id),
          reservationId: String(pendingReservation._id),
          status: current?.status || "missing",
        });
        throw error("Payment was saved but reservation synchronization failed", 500);
      }
    }
  }
  return {
    attempt: updated || (await ChapaPaymentAttempt.findById(attempt._id)),
    payment,
    replay: !updated,
  };
};

const synchronizeVerificationStatus = async (attempt, verification) => {
  const verified = extractVerificationData(verification);
  if (!verification?._chapaPending) assertVerificationMetadata(attempt, verified);
  const status = normalizeVerificationStatus(verified.status);
  diagnostic("verification.response", {
    attemptId: String(attempt._id),
    merchantReference: attempt.merchantReference,
    providerStatus: verified.status || "pending",
    pendingNotPaid: Boolean(verification?._chapaPending),
  });
  if (status === "SUCCESS")
    return confirmChapaAttempt({ attempt, verification });

  const chapaReference =
    typeof verified.reference === "string" && verified.reference.length > 0
      ? verified.reference
      : attempt.chapaReference || null;
  const updated = await ChapaPaymentAttempt.findOneAndUpdate(
    { _id: attempt._id, status: { $ne: "SUCCESS" } },
    { $set: { status, active: !["FAILED", "CANCELLED", "INCOMPLETE", "BLOCKED", "AUTH_NEEDED"].includes(status), chapaReference, lastProviderMessage: null } },
    { new: true },
  );
  const current = updated || (await ChapaPaymentAttempt.findById(attempt._id));
  return {
    attempt: current,
    payment: null,
    replay: !updated,
    successful: false,
  };
};

export const verifyChapaAttempt = async (reference) => {
  const attempt = await ChapaPaymentAttempt.findOne({
    $or: [{ merchantReference: reference }, { chapaReference: reference }],
  });
  if (!attempt) throw error("Payment attempt not found", 404, "PAYMENT_ATTEMPT_NOT_FOUND");
  if (attempt.environment !== chapaConfig.environment)
    throw error(
      "Payment environment does not match the configured Chapa environment",
      409,
      "PAYMENT_ENVIRONMENT_MISMATCH",
    );
  if (attempt.status === "SUCCESS")
    return {
      attempt,
      payment: await mongoose.model("Payment").findById(attempt.payment),
      replay: true,
    };
  diagnostic("verification.request", {
    attemptId: String(attempt._id),
    merchantReference: attempt.merchantReference,
    requestedReference: reference,
    environment: attempt.environment,
  });
  const verification = await verifyChapaPayment(attempt.merchantReference);
  return synchronizeVerificationStatus(attempt, verification);
};

export const verifyGuestChapaAttempt = async ({ email, reference }) => {
  if (typeof reference !== "string" || !reference.trim())
    throw error("Payment reference is required", 400);
  const attempt = await ChapaPaymentAttempt.findOne({
    $or: [{ merchantReference: reference }, { chapaReference: reference }],
  }).populate({ path: "folio", select: "reservation" });
  if (!attempt?.folio?.reservation) throw error("Payment attempt not found", 404, "PAYMENT_ATTEMPT_NOT_FOUND");
  const result = await verifyChapaAttempt(reference);
  // Read ownership before verification, then read the reservation again after
  // synchronization so the browser receives the authoritative post-payment
  // status instead of the stale PENDING document.
  const reservation = await getGuestReservationById({ email, reservationId: attempt.folio.reservation });
  return { ...result, reservation };
};


export const verifyWebhookSignature = (data, signature, format = "payload") => {
  const secret = chapaConfig.webhookSecret;

  if (
    !secret ||
    typeof signature !== "string" ||
    !/^[a-f0-9]{64}$/i.test(signature) ||
    (typeof data !== "string" && !Buffer.isBuffer(data))
  ) {
    return false;
  }

  const signedValue = format === "secret" ? secret : data;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(signedValue)
    .digest();

  const received = Buffer.from(signature, "hex");

  return (
    received.length === expected.length &&
    crypto.timingSafeEqual(received, expected)
  );
};


export const processChapaWebhook = async ({
  rawBody,
  signature,
  alternateSignature,
}) => {
  if (!Buffer.isBuffer(rawBody)) {
    throw error("Invalid webhook request body", 400);
  }

  let payload;

  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  }  catch (parseError) {
  console.error("CHAPA WEBHOOK JSON PARSE ERROR:", {
    message: parseError.message,
    rawBodyIsBuffer: Buffer.isBuffer(rawBody),
    rawBodyLength: rawBody?.length,
    contentPreview: rawBody?.toString("utf8").slice(0, 100),
  });

  throw error("Invalid webhook payload", 400);
}

  // Chapa's documented standard webhook signature checks.
  const validPayloadSignature = verifyWebhookSignature(
  rawBody,
  signature
);
  const validSecretSignature = verifyWebhookSignature(
    chapaConfig.webhookSecret,
    alternateSignature
  );
 console.log("CHAPA WEBHOOK SIGNATURE DIAGNOSTICS", {
  secretConfigured: Boolean(chapaConfig.webhookSecret),
  rawBodyIsBuffer: Buffer.isBuffer(rawBody),
  rawBodyLength: rawBody.length,

  xChapaSignaturePresent: Boolean(signature),
  xChapaSignatureLength: signature?.length ?? 0,
  xChapaSignatureValid: validPayloadSignature,

  chapaSignaturePresent: Boolean(alternateSignature),
  chapaSignatureLength: alternateSignature?.length ?? 0,
  chapaSignatureValid: validSecretSignature,
});
  if (!validPayloadSignature && !validSecretSignature) {
    throw error("Invalid Chapa webhook signature", 401);
  }

  if (!payload.event || !String(payload.event).startsWith("charge.")) {
    throw error("Unsupported Chapa webhook type", 400);
  }

  const attempt = await ChapaPaymentAttempt.findOne({
    merchantReference: payload.tx_ref,
    environment: payload.mode || chapaConfig.environment,
  });

  if (!attempt) {
    throw error("Payment attempt not found", 404);
  }

  if (attempt.status === "SUCCESS") {
    return { attempt, replay: true };
  }

  const verified = await verifyChapaPayment(attempt.merchantReference);

  return synchronizeVerificationStatus(attempt, verified);
};
