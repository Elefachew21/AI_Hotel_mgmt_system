import mongoose from "mongoose";

const reviewAnalysisSchema = new mongoose.Schema({
  review: { type: mongoose.Schema.Types.ObjectId, ref: "Review", required: true, unique: true, index: true },
  targetType: { type: String, enum: ["HOTEL", "RESTAURANT"], required: true, index: true },
  status: { type: String, enum: ["PENDING", "COMPLETED", "FAILED"], default: "PENDING", index: true },
  provider: { type: String, default: "heuristic" },
  model: { type: String, default: "local-v1" },
  sentiment: { type: String, enum: ["POSITIVE", "NEUTRAL", "NEGATIVE", "MIXED"], default: null },
  confidence: { type: Number, min: 0, max: 1, default: null },
  positiveTopics: { type: [String], default: [] },
  negativeTopics: { type: [String], default: [] },
  themes: { type: [String], default: [] },
  summary: { type: String, maxlength: 500, default: null },
  insight: { type: String, maxlength: 700, default: null },
  error: { type: String, maxlength: 500, default: null },
  attempts: { type: Number, default: 0, min: 0 },
  analyzedAt: { type: Date, default: null },
}, { timestamps: true });

reviewAnalysisSchema.index({ targetType: 1, status: 1, createdAt: -1 });
export default mongoose.model("ReviewAnalysis", reviewAnalysisSchema);
