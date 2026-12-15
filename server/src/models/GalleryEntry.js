import mongoose from "mongoose";
import { imageSchema } from "../media/image.schema.js";

const galleryEntrySchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 150 },
  description: { type: String, trim: true, maxlength: 1000, default: null },
  category: { type: String, trim: true, maxlength: 100, default: "General", index: true },
  altText: { type: String, required: true, trim: true, maxlength: 180 },
  isActive: { type: Boolean, default: true, index: true },
  isPublished: { type: Boolean, default: false, index: true },
  displayOrder: { type: Number, min: 0, default: 0, index: true },
  image: { type: imageSchema, default: null },
}, { timestamps: true });

galleryEntrySchema.index({ isActive: 1, isPublished: 1, category: 1, displayOrder: 1 });
export default mongoose.model("GalleryEntry", galleryEntrySchema);
