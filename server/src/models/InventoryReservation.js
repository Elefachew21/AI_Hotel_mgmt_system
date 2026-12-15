import mongoose from "mongoose";

const inventoryReservationSchema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: "FoodOrder", required: true, index: true },
  menuItem: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItem", required: true },
  inventoryItem: { type: mongoose.Schema.Types.ObjectId, ref: "InventoryItem", required: true, index: true },
  quantity: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
  unit: { type: String, required: true },
  status: { type: String, enum: ["RESERVED", "CONSUMED", "RELEASED"], default: "RESERVED", index: true },
  consumedAt: { type: Date, default: null },
  releasedAt: { type: Date, default: null },
}, { timestamps: true });

inventoryReservationSchema.index({ order: 1, inventoryItem: 1 }, { unique: true });

export default mongoose.model("InventoryReservation", inventoryReservationSchema);
