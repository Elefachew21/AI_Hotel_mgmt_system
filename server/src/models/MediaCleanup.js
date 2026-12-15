import mongoose from "mongoose";
import { MEDIA_PROVIDERS } from "../media/media.constants.js";

const mediaCleanupSchema = new mongoose.Schema({
  provider: { type: String, required: true, enum: MEDIA_PROVIDERS },
  asset: { type: mongoose.Schema.Types.ObjectId, ref: "MediaAsset", default: null },
  objects: [{ providerAssetId: { type: String, required: true }, providerResourceType: { type: String, default: "image" }, storageKey: { type: String, default: null } }],
  status: { type: String, required: true, enum: ["PENDING", "RETRYING", "COMPLETED", "FAILED"], default: "PENDING", index: true },
  attempts: { type: Number, default: 0, min: 0 },
  lastError: { type: String, default: null, maxlength: 500 },
  nextAttemptAt: { type: Date, default: null },
}, { timestamps: true });

mediaCleanupSchema.index({ status: 1, nextAttemptAt: 1 });
export default mongoose.model("MediaCleanup", mediaCleanupSchema);
