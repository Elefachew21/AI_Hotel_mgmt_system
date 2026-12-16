import mongoose from "mongoose";
import { MEDIA_PROCESSING_STATUSES, MEDIA_PROVIDERS, MEDIA_TYPES, MEDIA_VARIANT_PURPOSES } from "../media/media.constants.js";

const mediaAssetSchema = new mongoose.Schema({
  mediaType: { type: String, required: true, enum: MEDIA_TYPES },
  mimeType: { type: String, required: true, trim: true },
  fileSize: { type: Number, required: true, min: 1 },
  contentHash: { type: String, required: true, match: /^[a-f0-9]{64}$/i },
  provider: { type: String, required: true, enum: MEDIA_PROVIDERS },
  storageKey: { type: String, default: null, trim: true },
  providerAssetId: { type: String, default: null, trim: true },
  providerResourceType: { type: String, default: "image", trim: true },
  processingStatus: { type: String, required: true, enum: MEDIA_PROCESSING_STATUSES, default: "STORED" },
  variants: [{
    purpose: { type: String, required: true, enum: MEDIA_VARIANT_PURPOSES },
    storageKey: { type: String, default: null, trim: true },
    providerAssetId: { type: String, default: null, trim: true },
    providerResourceType: { type: String, default: "image", trim: true },
    mimeType: { type: String, required: true, trim: true },
    fileSize: { type: Number, required: true, min: 1 },
    width: { type: Number, min: 1, default: null },
    height: { type: Number, min: 1, default: null },
  }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });

mediaAssetSchema.index({ provider: 1, contentHash: 1, mediaType: 1 }, { unique: true });
// Cloudinary-backed assets intentionally have a null storageKey. A sparse
// unique index still indexes explicit null values, so use a partial index to
// enforce uniqueness only for local storage keys.
mediaAssetSchema.index(
  { provider: 1, storageKey: 1 },
  { unique: true, partialFilterExpression: { storageKey: { $type: "string" } } },
);
mediaAssetSchema.index({ processingStatus: 1, createdAt: 1 });

export default mongoose.model("MediaAsset", mediaAssetSchema);
