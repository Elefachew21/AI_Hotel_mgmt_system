import mongoose from "mongoose";

const folioItemSchema = new mongoose.Schema(
  {
    folio: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Folio",
      required: true,
      index: true
    },

    type: {
      type: String,
      enum: [
        "ROOM",
        "FOOD",
        "MINIBAR",
        "SERVICE",
        "OTHER"
      ],
      required: true,
      index: true
    },

    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500
    },

    quantity: {
      type: Number,
      required: true,
      min: 0.01
    },

    unitPrice: {
      type: Number,
      required: true,
      min: 0
    },

    total: {
      type: Number,
      required: true,
      min: 0
    },

    sourceType: {
      type: String,
      enum: [
        "ROOM",
        "RESTAURANT_ORDER",
        "MINIBAR",
        "MANUAL",
        "OTHER"
      ],
      required: true
    },

    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },

    originReservation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Reservation",
      default: null,
      index: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    }
  },
  {
    timestamps: true
  }
);

folioItemSchema.index({
  folio: 1,
  createdAt: -1
});

// A source operation may contribute a given charge only once.
folioItemSchema.index(
  { folio: 1, sourceType: 1, sourceId: 1, originReservation: 1 },
  {
    unique: true,
    partialFilterExpression: { sourceId: { $type: "objectId" } },
  },
);

export default mongoose.model("FolioItem", folioItemSchema);
