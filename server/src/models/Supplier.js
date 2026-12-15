import mongoose from "mongoose";

const supplierSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  contactPerson: { type: String, trim: true, maxlength: 160, default: null },
  phone: { type: String, trim: true, maxlength: 40, default: null },
  email: { type: String, trim: true, lowercase: true, maxlength: 254, default: null },
  address: { type: String, trim: true, maxlength: 500, default: null },
  isActive: { type: Boolean, default: true, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });

supplierSchema.index({ name: 1, isActive: 1 });

export default mongoose.model("Supplier", supplierSchema);
