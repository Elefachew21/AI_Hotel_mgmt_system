import rateLimit from "express-rate-limit";

const createAuthLimiter = ({ windowMs, limit, message }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message,
    },
  });

const loginLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: "Too many login attempts. Please try again later.",
});

const registerLimiter = createAuthLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: "Too many registration attempts. Please try again later.",
});

const forgotPasswordLimiter = createAuthLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  message: "Too many password-reset requests. Please try again later.",
});

const resetPasswordLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: "Too many password-reset attempts. Please try again later.",
});

const verifyEmailLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: "Too many verification attempts. Please try again later.",
});

const resendVerificationLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  message: "Too many verification requests. Please try again later.",
});
const publicInquiryLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: "Too many inquiries from this address. Please try again later.",
});
export {
  verifyEmailLimiter,
  resendVerificationLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
  loginLimiter,
  registerLimiter,
  publicInquiryLimiter,
};
