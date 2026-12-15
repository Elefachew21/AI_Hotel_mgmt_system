import mongoose from "mongoose";

const bedTypeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    code: { type: String, required: true, unique: true, trim: true, uppercase: true, match: /^[A-Z][A-Z0-9_]*$/ },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

export default mongoose.model("BedType", bedTypeSchema);
