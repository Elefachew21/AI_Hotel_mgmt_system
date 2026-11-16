import mongoose from "mongoose";

const otpSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    purpose: {
      type: String,
      required: true,
      enum: [
        "GUEST_REGISTRATION",
        "STAFF_EMAIL_VERIFICATION",
        "PASSWORD_RESET",
      ],
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    codeHash: {
      type: String,
      required: true,
      select: false,
    },

    expiresAt: {
      type: Date,
      required: true,
    },

    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },

    maxAttempts: {
      type: Number,
      required: true,
      default: 5,
    },

    consumedAt: {
      type: Date,
      default: null,
    },

    lastSentAt: {
      type: Date,
      required: true,
    },

    sendWindowStartedAt: {
      type: Date,
      required: true,
    },

    sendsInWindow: {
      type: Number,
      default: 1,
      min: 0,
    },

    cleanupAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

// One active OTP record per email and purpose.
otpSchema.index({ email: 1, purpose: 1 }, { unique: true });

// MongoDB automatically deletes records after cleanupAt.
otpSchema.index({ cleanupAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model("Otp", otpSchema);
