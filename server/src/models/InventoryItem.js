import mongoose from "mongoose";

const quantityValidator = (value) => {
  const text = value?.toString?.() ?? String(value);
  return /^\d+(\.\d{1,3})?$/.test(text);
};

const inventoryItemSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 80 },
  category: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, trim: true, maxlength: 1000, default: null },
  unit: { type: String, required: true, enum: ["UNIT", "BOX", "PACK", "KG", "G", "LITER", "ML", "PIECE", "DOZEN", "SLICE", "TEASPOON", "TABLESPOON", "CUP"] },
  densityGramsPerMl: { type: mongoose.Schema.Types.Decimal128, default: null, min: 0 },
  quantityOnHand: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0, validate: quantityValidator },
  reservedQuantity: { type: mongoose.Schema.Types.Decimal128, default: 0, min: 0, validate: quantityValidator },
  reorderLevel: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0, validate: quantityValidator },
  isActive: { type: Boolean, default: true, index: true },
  lowStockActive: { type: Boolean, default: false, index: true },
  lowStockCycle: { type: Number, default: 0, min: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true, toJSON: { transform: (_document, ret) => { for (const field of ["quantityOnHand", "reservedQuantity", "reorderLevel", "densityGramsPerMl"]) if (ret[field] !== undefined && ret[field] !== null) ret[field] = ret[field].toString(); return ret; } }, toObject: { transform: (_document, ret) => { for (const field of ["quantityOnHand", "reservedQuantity", "reorderLevel", "densityGramsPerMl"]) if (ret[field] !== undefined && ret[field] !== null) ret[field] = ret[field].toString(); return ret; } } });

inventoryItemSchema.index({ sku: 1 }, { unique: true });
inventoryItemSchema.index({ category: 1, isActive: 1 });
inventoryItemSchema.index({ lowStockActive: 1, isActive: 1 });

export default mongoose.model("InventoryItem", inventoryItemSchema);
