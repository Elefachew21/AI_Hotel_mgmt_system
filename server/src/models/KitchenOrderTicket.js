import mongoose from "mongoose";

const kitchenOrderTicketSchema = new mongoose.Schema(
  {
    kotNumber: {
      type: String,
      required: true,
      unique: true,
      index: true
    },

    foodOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FoodOrder",
      required: true,
      unique: true,
      index: true
    },

    table: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RestaurantTable",
      required: true,
      index: true
    },

    status: {
      type: String,
      enum: ["PENDING", "PREPARING", "COOKING", "READY", "SERVED", "CANCELLED"],
      default: "PENDING",
      index: true
    },

    assignedChef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    acceptedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    acceptedAt: {
      type: Date,
      default: null,
    },

    assignmentVersion: {
      type: Number,
      default: 0,
      min: 0,
    },

    estimatedDurationMinutes: { type: Number, default: null, min: 1, max: 1440 },
    estimatedCompletionAt: { type: Date, default: null, index: true },
    estimateSetBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    estimateSetAt: { type: Date, default: null },
    estimateRevision: { type: Number, default: 0, min: 0 },
    estimateOverdueAt: { type: Date, default: null },
    estimateEscalationLevel: { type: Number, default: 0, min: 0 },
    lastEstimateEscalatedAt: { type: Date, default: null },
    estimateEscalationEventId: { type: String, default: null, maxlength: 200 },

    acknowledgmentDueAt: { type: Date, default: null, index: true },
    acknowledgmentOverdueAt: { type: Date, default: null },
    acknowledgmentEscalationLevel: { type: Number, default: 0, min: 0 },
    lastAcknowledgmentEscalatedAt: { type: Date, default: null },
    acknowledgmentEscalationEventId: { type: String, default: null, maxlength: 200 },

    preparationDueAt: { type: Date, default: null, index: true },
    preparationOverdueAt: { type: Date, default: null },
    preparationEscalationLevel: { type: Number, default: 0, min: 0 },
    lastPreparationEscalatedAt: { type: Date, default: null },
    preparationEscalationEventId: { type: String, default: null, maxlength: 200 },

    collectionDueAt: { type: Date, default: null, index: true },
    collectionOverdueAt: { type: Date, default: null },
    collectionEscalationLevel: { type: Number, default: 0, min: 0 },
    lastCollectionEscalatedAt: { type: Date, default: null },
    collectionEscalationEventId: { type: String, default: null, maxlength: 200 },

    startedAt: {
      type: Date,
      default: null
    },

    readyAt: {
      type: Date,
      default: null
    },

    cancelledAt: {
      type: Date,
      default: null
    },

    startedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },

    completedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    servedAt: { type: Date, default: null },
    servedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    cancelledBy: {
  type: mongoose.Schema.Types.ObjectId,
  ref: "User",
  default: null
},
    cancellationReason: { type: String, trim: true, maxlength: 500, default: null },
  },
  {
    timestamps: true
  }
);

kitchenOrderTicketSchema.index({
  status: 1,
  createdAt: 1
});

kitchenOrderTicketSchema.index({ status: 1, assignedChef: 1, acknowledgmentDueAt: 1 });
kitchenOrderTicketSchema.index({ status: 1, preparationDueAt: 1 });
kitchenOrderTicketSchema.index({ status: 1, collectionDueAt: 1 });
kitchenOrderTicketSchema.index({ status: 1, estimatedCompletionAt: 1 });

export default mongoose.model(
  "KitchenOrderTicket",
  kitchenOrderTicketSchema
);
