import mongoose from "mongoose";

const inquiryMessageSchema = new mongoose.Schema({
  senderType: { type: String, enum: ["GUEST", "STAFF"], required: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  authorName: { type: String, trim: true, maxlength: 160, default: null },
  body: { type: String, required: true, trim: true, maxlength: 3000 },
  isInternal: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
}, { _id: true });

const internalNoteSchema = new mongoose.Schema({
  body: { type: String, required: true, trim: true, maxlength: 2000 },
  author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  createdAt: { type: Date, default: Date.now },
}, { _id: true });

const inquirySchema = new mongoose.Schema({
  reference: { type: String, unique: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
  phone: { type: String, trim: true, maxlength: 40, default: null },
  category: { type: String, trim: true, maxlength: 80, default: "GENERAL" },
  subject: { type: String, trim: true, maxlength: 160, default: null },
  message: { type: String, required: true, trim: true, maxlength: 3000 },
  status: { type: String, enum: ["NEW", "IN_PROGRESS", "RESPONDED", "WAITING_FOR_GUEST", "RESOLVED", "CLOSED"], default: "NEW", index: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  staffNotes: { type: String, trim: true, maxlength: 2000, default: null },
  messages: { type: [inquiryMessageSchema], default: [] },
  internalNotes: { type: [internalNoteSchema], default: [] },
  guestAccessTokenHash: { type: String, select: false, default: null },
  guestAccessToken: { type: String, select: false, default: null },
  guestAccessTokenExpiresAt: { type: Date, default: null },
  lastGuestReplyAt: { type: Date, default: null },
  lastStaffReplyAt: { type: Date, default: null },
}, { timestamps: true });

export default mongoose.model("Inquiry", inquirySchema);
