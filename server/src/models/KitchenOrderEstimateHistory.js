import mongoose from "mongoose";

const kitchenOrderEstimateHistorySchema = new mongoose.Schema({
  kitchenOrderTicket: { type: mongoose.Schema.Types.ObjectId, ref: "KitchenOrderTicket", required: true, index: true },
  previousDurationMinutes: { type: Number, default: null },
  newDurationMinutes: { type: Number, required: true, min: 1, max: 1440 },
  previousCompletionAt: { type: Date, default: null },
  newCompletionAt: { type: Date, required: true },
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  changedAt: { type: Date, default: Date.now },
  reason: { type: String, trim: true, maxlength: 500, default: null },
  revision: { type: Number, required: true, min: 1 },
}, { timestamps: true });

export default mongoose.model("KitchenOrderEstimateHistory", kitchenOrderEstimateHistorySchema);
