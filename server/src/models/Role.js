import mongoose from "mongoose";

const roleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, uppercase: true },
    displayName: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    permissions: [{ type: mongoose.Schema.Types.ObjectId, ref: "Permission" }],
    isSystemRole: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    isDeactivationProtected: { type: Boolean, default: false },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);
roleSchema.index({ name: 1 }, { unique: true });
export default mongoose.model("Role", roleSchema);
