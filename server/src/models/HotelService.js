import mongoose from "mongoose";
import { imageSchema } from "../media/image.schema.js";

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 150 },
  description: { type: String, trim: true, default: null, maxlength: 1000 },
  category: { type: String, trim: true, default: null, maxlength: 100 },
  isActive: { type: Boolean, default: true, index: true },
  isPublished: { type: Boolean, default: false, index: true },
  displayOrder: { type: Number, default: 0, min: 0, index: true },
  image: { type: imageSchema, default: null },
}, { timestamps: true });

schema.index({ isActive: 1, isPublished: 1, displayOrder: 1 });
export default mongoose.model("HotelService", schema);
