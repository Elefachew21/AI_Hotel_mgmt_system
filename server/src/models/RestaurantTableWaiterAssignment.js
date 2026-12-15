import mongoose from "mongoose";

const assignmentSchema = new mongoose.Schema({
  table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTable", required: true, index: true },
  waiter: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  active: { type: Boolean, default: true, index: true },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  endedAt: { type: Date, default: null },
}, { timestamps: true });

assignmentSchema.index({ table: 1, active: 1 }, { unique: true, partialFilterExpression: { active: true } });

export default mongoose.model("RestaurantTableWaiterAssignment", assignmentSchema);
