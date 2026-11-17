import mongoose from "mongoose";

const idempotencyRecordSchema = new mongoose.Schema(
  {
    scope: { type: String, required: true, trim: true, index: true },
    operation: { type: String, required: true, trim: true, index: true },
    keyHash: { type: String, required: true, trim: true },
    requestHash: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["PROCESSING", "SUCCEEDED", "FAILED"],
      required: true,
      index: true,
    },
    processingExpiresAt: { type: Date, default: null, index: true },
    responseStatus: { type: Number, default: null },
    responseBody: { type: mongoose.Schema.Types.Mixed, default: null },
    resourceId: { type: mongoose.Schema.Types.ObjectId, default: null },
    errorCode: { type: String, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

idempotencyRecordSchema.index(
  { scope: 1, operation: 1, keyHash: 1 },
  { unique: true },
);
idempotencyRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model("IdempotencyRecord", idempotencyRecordSchema);
