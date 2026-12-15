import mongoose from "mongoose";

const quantityValidator = (value) => /^\d+(\.\d{1,3})?$/.test(value?.toString?.() ?? String(value));

const stockMovementSchema = new mongoose.Schema({
  inventoryItem: { type: mongoose.Schema.Types.ObjectId, ref: "InventoryItem", required: true, index: true },
  movementType: { type: String, required: true, enum: ["RECEIPT", "ISSUE", "ADJUSTMENT"], index: true },
  quantity: { type: mongoose.Schema.Types.Decimal128, required: true, validate: quantityValidator },
  quantityBefore: { type: mongoose.Schema.Types.Decimal128, required: true, validate: quantityValidator },
  quantityAfter: { type: mongoose.Schema.Types.Decimal128, required: true, validate: quantityValidator },
  quantityDelta: { type: mongoose.Schema.Types.Decimal128, required: true },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", default: null },
  reason: { type: String, trim: true, maxlength: 500, default: null },
  department: { type: String, trim: true, maxlength: 120, default: null },
  reference: { type: String, trim: true, maxlength: 160, default: null },
  performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  operationReference: { type: String, required: true, trim: true, maxlength: 200 },
}, { timestamps: true, toJSON: { transform: (_document, ret) => { for (const field of ["quantity", "quantityBefore", "quantityAfter", "quantityDelta"]) if (ret[field] !== undefined && ret[field] !== null) ret[field] = ret[field].toString(); return ret; } }, toObject: { transform: (_document, ret) => { for (const field of ["quantity", "quantityBefore", "quantityAfter", "quantityDelta"]) if (ret[field] !== undefined && ret[field] !== null) ret[field] = ret[field].toString(); return ret; } } });

stockMovementSchema.index({ operationReference: 1 }, { unique: true });
stockMovementSchema.index({ inventoryItem: 1, createdAt: -1 });
stockMovementSchema.index({ movementType: 1, createdAt: -1 });

export default mongoose.model("StockMovement", stockMovementSchema);
