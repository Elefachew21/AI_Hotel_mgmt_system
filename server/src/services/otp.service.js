import crypto from "crypto";
import Otp from "../models/Otp.js";

const OTP_TTL_MINUTES = Number(process.env.OTP_TTL_MINUTES || 10);
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS || 5);
const OTP_RESEND_COOLDOWN_SECONDS = Number(
  process.env.OTP_RESEND_COOLDOWN_SECONDS || 60,
);
const OTP_MAX_SENDS_PER_WINDOW = Number(
  process.env.OTP_MAX_SENDS_PER_WINDOW || 3,
);
const OTP_SEND_WINDOW_MINUTES = Number(
  process.env.OTP_SEND_WINDOW_MINUTES || 15,
);

const OTP_HMAC_SECRET = process.env.OTP_HMAC_SECRET;

const ALLOWED_PURPOSES = [
  "GUEST_REGISTRATION",
  "STAFF_EMAIL_VERIFICATION",
  "PASSWORD_RESET",
];

const validateOtpConfiguration = () => {
  if (!OTP_HMAC_SECRET || Buffer.byteLength(OTP_HMAC_SECRET, "utf8") < 32) {
    throw new Error("OTP_HMAC_SECRET must be at least 32 bytes.");
  }

  const positiveValues = [
    OTP_TTL_MINUTES,
    OTP_MAX_ATTEMPTS,
    OTP_RESEND_COOLDOWN_SECONDS,
    OTP_MAX_SENDS_PER_WINDOW,
    OTP_SEND_WINDOW_MINUTES,
  ];

  if (
    positiveValues.some((value) => !Number.isSafeInteger(value) || value <= 0)
  ) {
    throw new Error("OTP configuration values must be positive integers.");
  }
};

const normalizeEmail = (email) => {
  if (typeof email !== "string" || !email.trim()) {
    throw Object.assign(new Error("A valid email is required."), {
      statusCode: 400,
    });
  }

  return email.trim().toLowerCase();
};

const validatePurpose = (purpose) => {
  if (!ALLOWED_PURPOSES.includes(purpose)) {
    throw Object.assign(new Error("Invalid OTP purpose."), {
      statusCode: 400,
    });
  }
};

const generateOtpCode = () => {
  return crypto.randomInt(100000, 1000000).toString();
};

const hashOtp = ({ email, purpose, code }) => {
  return crypto
    .createHmac("sha256", OTP_HMAC_SECRET)
    .update(`${purpose}:${email}:${code}`)
    .digest("hex");
};

const issueOtp = async ({ userId, email, purpose }) => {
  validateOtpConfiguration();

  const normalizedEmail = normalizeEmail(email);
  validatePurpose(purpose);

  if (!userId || !/^[a-f\d]{24}$/i.test(String(userId))) {
    throw Object.assign(new Error("A valid user ID is required."), {
      statusCode: 400,
    });
  }

  const now = new Date();

  const existingOtp = await Otp.findOne({
    email: normalizedEmail,
    purpose,
  });

  if (
    existingOtp &&
    existingOtp.lastSentAt &&
    now.getTime() - existingOtp.lastSentAt.getTime() <
      OTP_RESEND_COOLDOWN_SECONDS * 1000
  ) {
    throw Object.assign(
      new Error("Please wait before requesting another OTP."),
      { statusCode: 429 },
    );
  }

  let windowStartedAt = existingOtp?.sendWindowStartedAt || now;
  let sendsInWindow = existingOtp?.sendsInWindow || 0;

  const windowExpired =
    now.getTime() - windowStartedAt.getTime() >=
    OTP_SEND_WINDOW_MINUTES * 60 * 1000;

  if (windowExpired) {
    windowStartedAt = now;
    sendsInWindow = 0;
  }

  if (sendsInWindow >= OTP_MAX_SENDS_PER_WINDOW) {
    throw Object.assign(
      new Error("OTP request limit reached. Please try again later."),
      { statusCode: 429 },
    );
  }

  const code = generateOtpCode();
  const codeHash = hashOtp({
    email: normalizedEmail,
    purpose,
    code,
  });

  const expiresAt = new Date(now.getTime() + OTP_TTL_MINUTES * 60 * 1000);

  const cleanupAt = new Date(expiresAt.getTime() + 24 * 60 * 60 * 1000);

  await Otp.findOneAndUpdate(
    {
      email: normalizedEmail,
      purpose,
    },
    {
      $set: {
        userId,
        codeHash,
        expiresAt,
        attempts: 0,
        maxAttempts: OTP_MAX_ATTEMPTS,
        consumedAt: null,
        lastSentAt: now,
        sendWindowStartedAt: windowStartedAt,
        sendsInWindow: sendsInWindow + 1,
        cleanupAt,
      },
    },
    {
      upsert: true,
      new: true,
      runValidators: true,
      setDefaultsOnInsert: true,
    },
  );

  return {
    code,
    email: normalizedEmail,
    purpose,
    userId,
    expiresAt,
  };
};

const verifyOtp = async ({ userId, email, purpose, code }) => {
  validateOtpConfiguration();

  const normalizedEmail = normalizeEmail(email);
  validatePurpose(purpose);

  if (!userId || !/^[a-f\d]{24}$/i.test(String(userId))) {
    throw Object.assign(new Error("A valid user ID is required."), {
      statusCode: 400,
    });
  }

  if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
    throw Object.assign(new Error("A valid six-digit OTP is required."), {
      statusCode: 400,
    });
  }

  const otp = await Otp.findOne({
    email: normalizedEmail,
    purpose,
    userId,
    consumedAt: null,
    expiresAt: { $gt: new Date() },
  }).select("+codeHash");

  if (!otp) {
    throw Object.assign(
      new Error("OTP is invalid or has expired. Request a new code."),
      { statusCode: 400 },
    );
  }

  if (otp.attempts >= otp.maxAttempts) {
    throw Object.assign(
      new Error("Maximum OTP verification attempts exceeded."),
      { statusCode: 429 },
    );
  }

  const submittedHash = hashOtp({
    email: normalizedEmail,
    purpose,
    code,
  });

  const storedHash = Buffer.from(otp.codeHash, "hex");
  const submittedHashBuffer = Buffer.from(submittedHash, "hex");

  const isValid =
    storedHash.length === submittedHashBuffer.length &&
    crypto.timingSafeEqual(storedHash, submittedHashBuffer);

  if (!isValid) {
    otp.attempts += 1;
    await otp.save();

    throw Object.assign(new Error("Incorrect OTP code."), {
      statusCode: 400,
    });
  }

  otp.consumedAt = new Date();
  await otp.save();

  return {
    verified: true,
    email: normalizedEmail,
    userId: otp.userId,
  };
};

export { issueOtp, verifyOtp };
