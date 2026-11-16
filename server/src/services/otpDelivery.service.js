import { issueOtp } from "./otp.service.js";
import { sendOtpEmail } from "./email.service.js";
import Otp from "../models/Otp.js";
import logger from "../config/logger.js";

const invalidateIssuedOtp = async ({ email, purpose, userId, code }) => {
  try {
    const otp = await Otp.findOne({
      email,
      purpose,
      userId,
      consumedAt: null,
    }).select("+codeHash");

    if (!otp) return;

    // Avoid invalidating a newer OTP issued by another request.
    const crypto = await import("crypto");

    const expectedHash = crypto
      .createHmac("sha256", process.env.OTP_HMAC_SECRET)
      .update(`${purpose}:${email}:${code}`)
      .digest("hex");

    const storedHash = Buffer.from(otp.codeHash, "hex");
    const expectedBuffer = Buffer.from(expectedHash, "hex");

    if (
      storedHash.length === expectedBuffer.length &&
      crypto.timingSafeEqual(storedHash, expectedBuffer)
    ) {
      await Otp.updateOne(
        { _id: otp._id, codeHash: otp.codeHash },
        { $set: { consumedAt: new Date() } },
      );
    }
  } catch (error) {
    logger.error(
      { error: error.message },
      "Failed to invalidate OTP after email delivery failure",
    );
  }
};

const deliverOtp = async ({ userId, email, purpose }) => {
  const otp = await issueOtp({ userId, email, purpose });

  try {
    await sendOtpEmail({
      email: otp.email,
      code: otp.code,
      purpose: otp.purpose,
      expiresAt: otp.expiresAt,
    });

    return {
      email: otp.email,
      expiresAt: otp.expiresAt,
    };
  } catch (error) {
    await invalidateIssuedOtp({
      email: otp.email,
      purpose: otp.purpose,
      userId,
      code: otp.code,
    });

    logger.error(
      {
        userId: String(userId),
        purpose,
        error: error.message,
      },
      "OTP email delivery failed",
    );

    throw Object.assign(
      new Error("Unable to send verification email. Please try again later."),
      { statusCode: 503 },
    );
  }
};

export { deliverOtp };
