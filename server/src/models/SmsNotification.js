import mongoose from "mongoose";

const smsNotificationSchema = new mongoose.Schema(
  {
    notification: { type: mongoose.Schema.Types.ObjectId, ref: "Notification", default: null },
    eventId: { type: String, required: true, trim: true, maxlength: 200 },
    deduplicationKey: { type: String, required: true, trim: true, maxlength: 240 },
    kitchenOrderTicket: { type: mongoose.Schema.Types.ObjectId, ref: "KitchenOrderTicket", default: null, index: true },
    waiter: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    destinationPhone: { type: String, default: null, trim: true, maxlength: 32 },
    messageType: { type: String, required: true, trim: true, maxlength: 80 },
    message: { type: String, required: true, trim: true, maxlength: 1600 },
    status: { type: String, enum: ["QUEUED", "SENDING", "SENT", "FAILED"], default: "QUEUED", index: true },
    attempts: { type: Number, default: 0, min: 0 },
    nextAttemptAt: { type: Date, default: null, index: true },
    lockedAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
    provider: { type: String, default: null, trim: true, maxlength: 40 },
    providerMessageId: { type: String, default: null, trim: true, maxlength: 160 },
    providerRequestId: { type: String, default: null, trim: true, maxlength: 160 },
    providerStatus: { type: String, default: null, trim: true, maxlength: 80 },
    failureCode: { type: String, default: null, trim: true, maxlength: 80 },
    lastError: { type: String, default: null, trim: true, maxlength: 500 },
    retryable: { type: Boolean, default: false },
  },
  { timestamps: true },
);

smsNotificationSchema.index({ deduplicationKey: 1 }, { unique: true });
smsNotificationSchema.index({ status: 1, nextAttemptAt: 1, attempts: 1 });

export default mongoose.model("SmsNotification", smsNotificationSchema);
