import { executeIdempotently, toPlain } from "../services/idempotency.service.js";
import { listPendingAlternativePayments, submitAlternativePayment, verifyAlternativePayment } from "../services/payment.service.js";
import { getPublicPricingSettings } from "../services/operationalSettings.service.js";
import { createNotification } from "../services/notification.service.js";
import { findActiveUsersWithPermission } from "../services/permission.service.js";

const notifyPaymentVerificationStaff = async (payment) => {
  try {
    const recipients = await findActiveUsersWithPermission("payments:create");
    const area = payment.restaurantBill ? "restaurant bill" : "room reservation";
    await Promise.all(recipients.map((recipient) => createNotification({ recipient: recipient._id, type: "PAYMENT_VERIFICATION_REQUIRED", title: "Payment verification required", message: `${payment.method === "CBE_TRANSFER" ? "CBE transfer" : "Cash payment"} of ${payment.amount} ETB is awaiting verification for a ${area}.`, resourceType: "Payment", resourceId: payment._id, eventId: `payment-verification:${payment._id}`, deduplicationKey: `payment-verification:${payment._id}` })));
  } catch { /* Persisted payments remain the source of truth if notification delivery fails. */ }
};

export const options = async (req, res, next) => { try { return res.json({ success: true, data: await getPublicPricingSettings() }); } catch (error) { return next(error); } };
export const submitGuest = async (req, res, next) => { try { const reservationId = req.params.id; const result = await executeIdempotently({ req, operation: "guest.alternative-payment.submit", payload: { ...req.body, reservationId }, execute: async (idempotency) => ({ statusCode: 201, body: { success: true, data: { payment: toPlain(await submitAlternativePayment({ actor: req.user, reservationId, ...req.body, idempotency })) } } }) }); if (!result.replay) await notifyPaymentVerificationStaff(result.body.data.payment); return res.status(result.statusCode).json(result.body); } catch (error) { return next(error); } };
export const submitRestaurant = async (req, res, next) => { try { const billToken = req.params.token; const result = await executeIdempotently({ req, publicScope: billToken, operation: "restaurant.alternative-payment.submit", payload: { ...req.body, billToken }, execute: async (idempotency) => ({ statusCode: 201, body: { success: true, data: { payment: toPlain(await submitAlternativePayment({ restaurantBillToken: billToken, ...req.body, idempotency })) } } }) }); if (!result.replay) await notifyPaymentVerificationStaff(result.body.data.payment); return res.status(result.statusCode).json(result.body); } catch (error) { return next(error); } };
export const pending = async (req, res, next) => { try { return res.json({ success: true, data: { payments: await listPendingAlternativePayments({ actor: req.user }) } }); } catch (error) { return next(error); } };
export const verify = async (req, res, next) => { try { const result = await executeIdempotently({ req, operation: "alternative-payment.verify", payload: { paymentId: req.params.id, ...req.body }, execute: async (idempotency) => ({ statusCode: 200, body: { success: true, data: { payment: toPlain(await verifyAlternativePayment({ actor: req.user, paymentId: req.params.id, ...req.body, idempotency })) } } }) }); return res.status(result.statusCode).json(result.body); } catch (error) { return next(error); } };
