import mongoose from "mongoose";
import { imageSchema } from "../media/image.schema.js";

const menuItemSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150
    },

    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null
    },

    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      index: true
    },

    price: {
      type: Number,
      required: true,
      min: 0
    },

    imageUrl: {
      type: String,
      trim: true,
      default: null
    },
    image: { type: imageSchema, default: null },

    isAvailable: {
      type: Boolean,
      default: true,
      index: true
    },

    isActive: {
      type: Boolean,
      default: true,
      index: true
    },
    recipe: [{
      inventoryItem: { type: mongoose.Schema.Types.ObjectId, ref: "InventoryItem", required: true },
      quantity: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
      unit: { type: String, required: true, enum: ["UNIT", "BOX", "PACK", "KG", "G", "LITER", "ML", "PIECE", "DOZEN", "SLICE", "TEASPOON", "TABLESPOON", "CUP"] },
      wasteFactor: { type: Number, min: 0, max: 1, default: 0 },
    }],
    recipeVersion: { type: Number, default: 1, min: 1 },
  },
  {
    timestamps: true
  }
);

menuItemSchema.index({
  category: 1,
  isAvailable: 1,
  isActive: 1
});

export default mongoose.model("MenuItem", menuItemSchema);
