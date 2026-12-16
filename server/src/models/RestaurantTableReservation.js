import mongoose from "mongoose";
import crypto from "crypto";

const reservationSchema = new mongoose.Schema({
  reservationNumber: { type: String, required: true, unique: true, index: true },
  publicToken: { type: String, required: true, unique: true, index: true, select: false, default: () => crypto.randomBytes(32).toString("hex") },
  reservationDate: { type: String, required: true, index: true },
  reservationTime: { type: String, required: true },
  partySize: { type: Number, required: true, min: 1, max: 50 },
  seatingPreference: { type: String, trim: true, maxlength: 100, default: null },
  guestName: { type: String, required: true, trim: true, maxlength: 150 },
  guestEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
  guestPhone: { type: String, required: true, trim: true, maxlength: 40 },
  notes: { type: String, trim: true, maxlength: 500, default: null },
  table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTable", default: null, index: true },
  status: { type: String, enum: ["PENDING", "CONFIRMED", "REJECTED", "CANCELLED"], default: "PENDING", index: true },
  rejectionReason: { type: String, trim: true, maxlength: 500, default: null },
  managedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  managedAt: { type: Date, default: null },
}, { timestamps: true });

reservationSchema.index({ table: 1, reservationDate: 1, reservationTime: 1, status: 1 });

export default mongoose.model("RestaurantTableReservation", reservationSchema);
