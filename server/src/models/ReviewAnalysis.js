import mongoose from "mongoose";

const reviewAnalysisSchema = new mongoose.Schema(
  {
    review: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Review",
      required: true,
      unique: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["QUEUED", "PROCESSING", "COMPLETED", "FAILED"],
      default: "QUEUED",
      required: true,
      index: true,
    },
    sentiment: {
      type: String,
      enum: ["POSITIVE", "NEGATIVE"],
      default: null,
    },
    positiveProbability: { type: Number, min: 0, max: 1, default: null },
    negativeProbability: { type: Number, min: 0, max: 1, default: null },
    confidence: { type: Number, min: 0, max: 1, default: null },
    modelVersion: { type: String, trim: true, maxlength: 120, default: null },
    attempts: { type: Number, min: 0, default: 0 },
    nextAttemptAt: { type: Date, default: null, index: true },
    lockedAt: { type: Date, default: null },
    lastError: { type: String, trim: true, maxlength: 500, default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

reviewAnalysisSchema.index({ status: 1, nextAttemptAt: 1, attempts: 1 });

export default mongoose.model("ReviewAnalysis", reviewAnalysisSchema);
