import mongoose from "mongoose";

const kitchenOrderAssignmentHistorySchema = new mongoose.Schema(
  {
    kitchenOrderTicket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "KitchenOrderTicket",
      required: true,
      index: true,
    },
    action: {
      type: String,
      enum: ["ACCEPTED", "REASSIGNED"],
      required: true,
    },
    previousChef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    newChef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    assignmentVersion: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  { timestamps: true, versionKey: false },
);

kitchenOrderAssignmentHistorySchema.index({ kitchenOrderTicket: 1, createdAt: 1 });

export default mongoose.model(
  "KitchenOrderAssignmentHistory",
  kitchenOrderAssignmentHistorySchema,
);
