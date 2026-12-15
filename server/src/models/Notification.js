import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    resourceType: {
      type: String,
      trim: true,
      maxlength: 80,
      default: null,
    },
    resourceId: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    eventId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    deduplicationKey: {
      type: String,
      trim: true,
      maxlength: 200,
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

// One business event can create one persistent notification for a recipient.
notificationSchema.index(
  { recipient: 1, eventId: 1 },
  { unique: true },
);

// A broader deduplication key can protect equivalent events from different
// producers while allowing notifications without such a key.
notificationSchema.index(
  { recipient: 1, deduplicationKey: 1 },
  {
    unique: true,
    partialFilterExpression: { deduplicationKey: { $type: "string" } },
  },
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

export default mongoose.model("Notification", notificationSchema);
