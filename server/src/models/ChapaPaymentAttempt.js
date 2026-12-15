import mongoose from "mongoose";

const chapaPaymentAttemptSchema = new mongoose.Schema(
  {
    folio: { type: mongoose.Schema.Types.ObjectId, ref: "Folio", required: false, default: null, index: true },
    restaurantBill: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantBill", default: null, index: true },
    guestReservationPayment: { type: Boolean, default: false, index: true },
    active: { type: Boolean, default: true, index: true },
    initiatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    merchantReference: { type: String, required: true, unique: true, maxlength: 20 },
    providerTxReference: { type: String, default: null, maxlength: 100 },
    chapaReference: { type: String, default: null },
    amount: { type: Number, required: true, min: 0.01 },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, enum: ["ETB"] },
    environment: { type: String, required: true, enum: ["test", "live"] },
    status: {
      type: String,
      required: true,
      enum: ["INITIALIZING", "PENDING", "SUCCESS", "FAILED", "CANCELLED", "INCOMPLETE", "BLOCKED", "AUTH_NEEDED"],
      default: "INITIALIZING",
      index: true,
    },
    checkoutUrl: { type: String, default: null },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: "Payment", default: null },
    lastProviderMessage: { type: String, default: null, maxlength: 500 },
    idempotencyScope: { type: String, required: true },
    idempotencyKeyHash: { type: String, required: true },
    idempotencyRequestHash: { type: String, required: true },
    lastWebhookEvent: { type: String, default: null },
  },
  { timestamps: true },
);

chapaPaymentAttemptSchema.index({ idempotencyScope: 1, idempotencyKeyHash: 1 }, { unique: true });
chapaPaymentAttemptSchema.index(
  { chapaReference: 1 },
  { unique: true, partialFilterExpression: { chapaReference: { $type: "string" } } },
);
chapaPaymentAttemptSchema.index(
  { folio: 1, guestReservationPayment: 1, active: 1 },
  { unique: true, partialFilterExpression: { guestReservationPayment: true, active: true } },
);

export default mongoose.model("ChapaPaymentAttempt", chapaPaymentAttemptSchema);
