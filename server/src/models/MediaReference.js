import mongoose from "mongoose";
import { MEDIA_OWNER_TYPES, MEDIA_PURPOSES } from "../media/media.constants.js";

const mediaReferenceSchema = new mongoose.Schema({
  mediaAsset: { type: mongoose.Schema.Types.ObjectId, ref: "MediaAsset", required: true },
  ownerType: { type: String, required: true, enum: MEDIA_OWNER_TYPES },
  ownerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  purpose: { type: String, required: true, enum: MEDIA_PURPOSES },
}, { timestamps: { createdAt: true, updatedAt: false } });

mediaReferenceSchema.index({ mediaAsset: 1, ownerType: 1, ownerId: 1, purpose: 1 }, { unique: true });
mediaReferenceSchema.index({ ownerType: 1, ownerId: 1, purpose: 1 });

export default mongoose.model("MediaReference", mediaReferenceSchema);
