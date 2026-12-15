import mongoose from 'mongoose';
import { imageSchema } from '../media/image.schema.js';

const bedConfigurationSchema = new mongoose.Schema(
  {
    bedType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BedType',
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      max: 20,
      validate: {
        validator: Number.isInteger,
        message: 'Bed quantity must be a whole number',
      },
    },
  },
  { _id: false },
);

const roomTypeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      match: /^[A-Z][A-Z0-9_]*$/,
    },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    maxOccupancy: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
      validate: {
        validator: Number.isInteger,
        message: 'Maximum occupancy must be a whole number',
      },
    },
    bedConfiguration: { type: [bedConfigurationSchema], default: [] },
    roomSize: {
      value: { type: Number, min: 0 },
      unit: { type: String, enum: ['SQ_M', 'SQ_FT'], default: 'SQ_M' },
    },
    amenities: { type: [String], default: [] },
    basePrice: { type: Number, required: true, min: 0 },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: /^[A-Z]{3}$/,
      default: 'ETB',
    },
    isActive: { type: Boolean, default: true, index: true },
    image: { type: imageSchema, default: null },
  },
  { timestamps: true },
);

roomTypeSchema.index({ isActive: 1, name: 1 });

export default mongoose.model('RoomType', roomTypeSchema);
