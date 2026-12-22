import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
  {
    folio: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Folio",
      required: false,
      index: true
    },
    restaurantBill: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantBill", default: null, index: true },

    amount: {
      type: Number,
      required: true,
      min: 0.01
    },

    method: {
      type: String,
      enum: [
        "CASH",
        "CARD",
        "TELEBIRR",
        "CHAPA",
        "CBE_TRANSFER",
        "BANK_TRANSFER",
        "OTHER"
      ],
      required: true,
      index: true
    },

    status: {
      type: String,
      enum: [
        "PENDING",
        "COMPLETED",
        "FAILED",
        "REFUNDED",
        "REJECTED"
      ],
      default: "COMPLETED",
      index: true
    },

    transactionReference: {
      type: String,
      trim: true,
      maxlength: 200,
      // Optional cash payments must remain absent from the unique reference
      // indexes. Explicit null values are still indexed by MongoDB.
      default: undefined
    },

    paidAt: {
      type: Date,
      default: Date.now
    },

    receivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    verifiedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: null },
    proofReference: { type: String, trim: true, maxlength: 500, default: null },

    notes: {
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

paymentSchema.index({
  folio: 1,
  createdAt: -1
});
paymentSchema.index({ restaurantBill: 1, transactionReference: 1 }, { unique: true, sparse: true });
paymentSchema.index(
  { idempotencyScope: 1, idempotencyKeyHash: 1 },
  { unique: true, partialFilterExpression: { idempotencyKeyHash: { $type: "string" } } },
);

paymentSchema.index({
  transactionReference: 1,
}, {
  unique: true,
  sparse: true,
});

export default mongoose.model("Payment", paymentSchema);
