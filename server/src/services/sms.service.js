import SmsNotification from "../models/SmsNotification.js";
import User from "../models/User.js";
import RestaurantTableWaiterAssignment from "../models/RestaurantTableWaiterAssignment.js";
import { sendSms } from "./sms.provider.js";
import logger from "../config/logger.js";

const MAX_ATTEMPTS = Math.max(Number.parseInt(process.env.SMS_MAX_ATTEMPTS || "4", 10), 1);
const RETRY_DELAYS_MS = [60_000, 300_000, 900_000, 1_800_000];
let smsSender = sendSms;

export const setSmsSenderForTests = (sender) => {
  smsSender = sender || sendSms;
};

export const normalizeEthiopianPhone = (value) => {
  const compact = String(value || "").replace(/[\s()\-]/g, "");
  const local = compact.replace(/^\+?251/, "0");
  if (!/^0[79]\d{8}$/.test(local)) return null;
  return local;
};

const safeError = (error) => String(error?.message || "SMS delivery failed").slice(0, 500);

export const buildKotReadyMessage = ({ kotNumber, tableNumber, orderNumber }) =>
  `Gethéva Hotel: KOT ${kotNumber} for Table ${tableNumber}${orderNumber ? ` (Order ${orderNumber})` : ""} is READY. Please collect and serve.`;

export const queueKotReadySms = async ({ notification = null, kot, assignment = null }) => {
  const eventId = `kot-ready:${kot._id}`;
  const waiterId = assignment?.waiter || null;
  const deduplicationKey = `kot-ready-sms:${kot._id}:${waiterId || "unassigned"}`;
  const phone = normalizeEthiopianPhone(assignment?.waiterPhone);
  const message = buildKotReadyMessage({ kotNumber: kot.kotNumber, tableNumber: kot.table?.tableNumber || "", orderNumber: kot.foodOrder?.orderNumber });

  const base = {
    notification: notification?._id || null,
    eventId,
    deduplicationKey,
    kitchenOrderTicket: kot._id,
    waiter: waiterId,
    destinationPhone: phone || assignment?.waiterPhone || null,
    messageType: "RESTAURANT_KOT_READY",
    message,
  };

  if (!assignment) {
    return SmsNotification.findOneAndUpdate(
      { deduplicationKey },
      { $setOnInsert: { ...base, status: "FAILED", failureCode: "NO_ASSIGNED_WAITER", failedAt: new Date(), lastError: "No active waiter is assigned to the table" } },
      { upsert: true, new: true },
    );
  }

  if (!phone) {
    return SmsNotification.findOneAndUpdate(
      { deduplicationKey },
      { $setOnInsert: { ...base, status: "FAILED", failureCode: "MISSING_OR_INVALID_PHONE", failedAt: new Date(), lastError: "Assigned waiter has no valid Ethiopian mobile number" } },
      { upsert: true, new: true },
    );
  }

  return SmsNotification.findOneAndUpdate(
    { deduplicationKey },
    { $setOnInsert: { ...base, status: "QUEUED", nextAttemptAt: new Date() } },
    { upsert: true, new: true },
  );
};

const claimNext = async () => SmsNotification.findOneAndUpdate(
  {
    $or: [
      { status: "QUEUED", $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: new Date() } }] },
      { status: "FAILED", retryable: true, attempts: { $lt: MAX_ATTEMPTS }, nextAttemptAt: { $lte: new Date() } },
    ],
  },
  { $set: { status: "SENDING", lockedAt: new Date() }, $inc: { attempts: 1 } },
  { sort: { createdAt: 1 }, new: true },
);

export const processSmsOutbox = async ({ limit = 10 } = {}) => {
  let processed = 0;
  while (processed < limit) {
    const item = await claimNext();
    if (!item) break;
    processed += 1;
    try {
      const result = await smsSender({ phone: item.destinationPhone, message: item.message });
      await SmsNotification.updateOne({ _id: item._id, status: "SENDING" }, { $set: { status: "SENT", sentAt: new Date(), lockedAt: null, retryable: false, provider: result.provider, providerMessageId: result.messageId, providerRequestId: result.requestId, providerStatus: result.providerStatus, lastError: null } });
    } catch (error) {
      const retryable = Boolean(error.retryable) && item.attempts < MAX_ATTEMPTS;
      const nextAttemptAt = retryable ? new Date(Date.now() + (RETRY_DELAYS_MS[Math.min(item.attempts - 1, RETRY_DELAYS_MS.length - 1)] || RETRY_DELAYS_MS.at(-1))) : null;
      await SmsNotification.updateOne({ _id: item._id, status: "SENDING" }, { $set: { status: "FAILED", failedAt: new Date(), lockedAt: null, retryable, nextAttemptAt, failureCode: error.code || "SMS_DELIVERY_FAILED", lastError: safeError(error) } });
      logger.warn({ smsNotificationId: item._id, code: error.code, retryable }, "SMS notification delivery failed");
    }
  }
  return processed;
};

export const resolveActiveWaiterAssignment = async (tableId) => {
  const assignment = await RestaurantTableWaiterAssignment.findOne({ table: tableId, active: true }).lean();
  if (!assignment) return null;
  const waiter = await User.findOne({ _id: assignment.waiter, status: "ACTIVE" }).select("_id phone").lean();
  return waiter ? { ...assignment, waiterPhone: waiter.phone || null } : { ...assignment, waiterPhone: null };
};
