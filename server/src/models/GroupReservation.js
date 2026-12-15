import mongoose from "mongoose";

const groupReservationSchema = new mongoose.Schema(
  {
    groupNumber: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    organizerCustomer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
    contact: {
      email: { type: String, trim: true, lowercase: true, maxlength: 254, default: null },
      phone: { type: String, trim: true, maxlength: 50, default: null },
    },
    status: { type: String, enum: ["ACTIVE", "CANCELLED", "COMPLETED"], default: "ACTIVE", index: true },
    billingMode: { type: String, enum: ["SEPARATE", "MASTER"], default: "SEPARATE" },
    masterFolio: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Folio",
      default: null,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

groupReservationSchema.index(
  { masterFolio: 1 },
  { unique: true, partialFilterExpression: { masterFolio: { $type: "objectId" } } },
);

export default mongoose.model("GroupReservation", groupReservationSchema);
