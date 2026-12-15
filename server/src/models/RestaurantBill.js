import mongoose from "mongoose";

const restaurantBillSchema = new mongoose.Schema({
  table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTable", required: true, index: true },
  session: { type: mongoose.Schema.Types.ObjectId, ref: "OrderSession", required: true, unique: true, index: true },
  status: { type: String, enum: ["OPEN", "BILL_REQUESTED", "PAID", "CANCELLED"], default: "OPEN", index: true },
  currency: { type: String, enum: ["ETB"], default: "ETB" },
  paidAmount: { type: Number, default: 0, min: 0 },
  outstandingAmount: { type: Number, default: 0, min: 0 },
  paymentSequence: { type: Number, default: 0, min: 0 },
  billToken: { type: String, required: true, unique: true, index: true, select: false },
  billRequestedAt: { type: Date, default: null },
  billRequestedBy: { type: String, default: "PUBLIC_CUSTOMER" },
}, { timestamps: true });

export default mongoose.model("RestaurantBill", restaurantBillSchema);
