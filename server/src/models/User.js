import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
    },

    lastName: {
      type: String,
      required: true,
      trim: true,
    },
    username: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    phone: {
      type: String,
      trim: true,
    },

    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    role: { type: String, required: true, trim: true, uppercase: true },
    roleRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Role",
      default: null,
    },

    status: {
      type: String,
      required: true,
      enum: ["ACTIVE", "INACTIVE", "SUSPENDED"],
      default: "ACTIVE",
    },

    lastLoginAt: { type: Date },
    tokenVersion: { type: Number, default: 0, min: 0 },
    emailVerified: { type: Boolean, default: false, required: true },
    passwordResetTokenHash: {
      type: String,
      default: null,
      select: false,
    },

    passwordResetExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },

    passwordResetAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },

    guestPreferences: {
      language: { type: String, enum: ["en", "am"], default: "en" },
      emailNotifications: { type: Boolean, default: true },
    },
  },
  {
    timestamps: true,
  },
);
userSchema.index({ roleRef: 1 });

export default mongoose.model("User", userSchema);
