import mongoose from "mongoose";
import { imageSchema } from "../media/image.schema.js";

const restaurantProfileSchema = new mongoose.Schema({
  singletonKey: { type: String, default: "RESTAURANT", unique: true, select: false },
  name: { type: String, required: true, trim: true, maxlength: 150 },
  shortDescription: { type: String, trim: true, maxlength: 400, default: null },
  description: { type: String, trim: true, maxlength: 1500, default: null },
  cuisine: { type: String, trim: true, maxlength: 150, default: null },
  highlights: { type: [String], default: [] },
  openingHours: { type: String, trim: true, maxlength: 1000, default: null },
  location: { type: String, trim: true, maxlength: 250, default: null },
  contact: { type: String, trim: true, maxlength: 250, default: null },
  isActive: { type: Boolean, default: true, index: true },
  isPublished: { type: Boolean, default: false, index: true },
  displayOrder: { type: Number, min: 0, default: 0, index: true },
  image: { type: imageSchema, default: null },
}, { timestamps: true });

restaurantProfileSchema.index({ isActive: 1, isPublished: 1, displayOrder: 1 });
export default mongoose.model("RestaurantProfile", restaurantProfileSchema);
