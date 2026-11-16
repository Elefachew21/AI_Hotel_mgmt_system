import crypto from "crypto";
import User from "../models/User.js";
import { hashPassword } from "./auth.service.js";
import { sendPasswordResetEmail } from "./email.service.js";
import logger from "../config/logger.js";

const PASSWORD_RESET_TTL_MINUTES = Number(
  process.env.PASSWORD_RESET_TTL_MINUTES || 10,
);

const PASSWORD_RESET_MAX_ATTEMPTS = Number(
  process.env.PASSWORD_RESET_MAX_ATTEMPTS || 5,
);

const normalizeEmail = (email) => {
  if (typeof email !== "string" || !email.trim()) {
    throw Object.assign(new Error("A valid email is required."), {
      statusCode: 400,
    });
  }

  return email.trim().toLowerCase();
};

const validateConfiguration = () => {
  if (
    !Number.isSafeInteger(PASSWORD_RESET_TTL_MINUTES) ||
    PASSWORD_RESET_TTL_MINUTES <= 0 ||
    !Number.isSafeInteger(PASSWORD_RESET_MAX_ATTEMPTS) ||
    PASSWORD_RESET_MAX_ATTEMPTS <= 0
  ) {
    throw new Error("Invalid password-reset configuration.");
  }
};

const hashResetCode = (email, code) => {
  return crypto.createHash("sha256").update(`${email}:${code}`).digest("hex");
};

const requestPasswordReset = async (email) => {
  validateConfiguration();

  const normalizedEmail = normalizeEmail(email);

  const user = await User.findOne({ email: normalizedEmail });

  // Do not reveal whether this email belongs to an account.
  if (!user || user.status !== "ACTIVE") {
    return {
      message: "If the account exists, a password-reset code will be sent.",
    };
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  const tokenHash = hashResetCode(normalizedEmail, code);

  const expiresAt = new Date(
    Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000,
  );

  user.passwordResetTokenHash = tokenHash;
  user.passwordResetExpiresAt = expiresAt;
  user.passwordResetAttempts = 0;

  await user.save();

  try {
    await sendPasswordResetEmail({
      email: normalizedEmail,
      code,
      expiresAt,
    });
  } catch (error) {
    // Clear only the reset code created by this request.
    await User.updateOne(
      {
        _id: user._id,
        passwordResetTokenHash: tokenHash,
      },
      {
        $set: {
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
          passwordResetAttempts: 0,
        },
      },
    );

    logger.error(
      {
        userId: String(user._id),
        error: error.message,
      },
      "Password-reset email delivery failed",
    );

    // Keep the public response generic.
  }

  return {
    message: "If the account exists, a password-reset code will be sent.",
  };
};

const resetPassword = async ({ email, code, password }) => {
  validateConfiguration();

  const normalizedEmail = normalizeEmail(email);

  if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
    throw Object.assign(
      new Error("A valid six-digit reset code is required."),
      { statusCode: 400 },
    );
  }

  if (typeof password !== "string" || !password) {
    throw Object.assign(new Error("A new password is required."), {
      statusCode: 400,
    });
  }

  const user = await User.findOne({
    email: normalizedEmail,
    passwordResetExpiresAt: { $gt: new Date() },
    passwordResetTokenHash: { $ne: null },
  }).select("+passwordResetTokenHash +passwordResetExpiresAt");

  if (!user) {
    throw Object.assign(new Error("Reset code is invalid or has expired."), {
      statusCode: 400,
    });
  }

  if (user.passwordResetAttempts >= PASSWORD_RESET_MAX_ATTEMPTS) {
    throw Object.assign(
      new Error("Maximum password-reset attempts exceeded."),
      { statusCode: 429 },
    );
  }

  const submittedHash = hashResetCode(normalizedEmail, code);

  const storedBuffer = Buffer.from(user.passwordResetTokenHash, "hex");

  const submittedBuffer = Buffer.from(submittedHash, "hex");

  const isValid =
    storedBuffer.length === submittedBuffer.length &&
    crypto.timingSafeEqual(storedBuffer, submittedBuffer);

  if (!isValid) {
    user.passwordResetAttempts += 1;
    await user.save();

    throw Object.assign(new Error("Incorrect password-reset code."), {
      statusCode: 400,
    });
  }

  user.passwordHash = await hashPassword(password);

  // Invalidate previously issued tokens.
  user.tokenVersion += 1;

  // Clear reset information after successful use.
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  user.passwordResetAttempts = 0;

  await user.save();

  return {
    message: "Password has been reset successfully.",
  };
};

export { requestPasswordReset, resetPassword };
