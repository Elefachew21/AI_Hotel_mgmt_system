import mongoose from "mongoose";
import crypto from "crypto";

const foodOrderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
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

    session: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "OrderSession",
      required: true,
      index: true
    },

    bill: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RestaurantBill",
      default: null,
      index: true,
    },

    trackingToken: {
      type: String,
      required: true,
      unique: true,
      index: true,
      select: false,
      default: () => crypto.randomBytes(32).toString("hex"),
    },

    folio: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Folio",
      default: null,
      index: true
    },

    status: {
      type: String,
      enum: [
        "PENDING",
        "CONFIRMED",
        "PREPARING",
        "READY",
        "COMPLETED",
        "CANCELLED"
      ],
      default: "PENDING",
      index: true
    },

    totalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    baseAmount: { type: Number, min: 0, default: null },
    taxAmount: { type: Number, min: 0, default: 0 },
    serviceChargeAmount: { type: Number, min: 0, default: 0 },
    pricingTaxRate: { type: Number, min: 0, max: 100, default: 0 },
    pricingServiceChargeRate: { type: Number, min: 0, max: 100, default: 0 },
    pricingCurrency: { type: String, default: "ETB" },

    customerNotes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null
    },
    idempotencyScope: { type: String, default: null },
    idempotencyKeyHash: { type: String, default: null },
    idempotencyRequestHash: { type: String, default: null }
  },
  {
    timestamps: true
  }
);

foodOrderSchema.index({ table: 1, createdAt: -1 });
foodOrderSchema.index({ status: 1, createdAt: -1 });
foodOrderSchema.index(
  { idempotencyScope: 1, idempotencyKeyHash: 1 },
  { unique: true, partialFilterExpression: { idempotencyKeyHash: { $type: "string" } } },
);

export default mongoose.model("FoodOrder", foodOrderSchema);
