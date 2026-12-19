import express from "express";

import {
  login,
  register,
  logout,
  logoutAll,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPasswordController,
  refresh,
  me,
  updateMe,
  changePassword,
  profileImage,
} from "../controllers/auth.controller.js";

import { authenticate } from "../middleware/authenticate.js";
import { validate } from "../middleware/validate.js";

import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  profileUpdateSchema,
  changePasswordSchema,
} from "../utils/validation/auth.validation.js";
import { parseOptionalProfileImage } from "../middleware/profileUpload.js";

import {
  loginLimiter,
  registerLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
  verifyEmailLimiter,
  resendVerificationLimiter,
} from "../middleware/authRateLimit.js";

const router = express.Router();

router.post("/register", registerLimiter, validate(registerSchema), register);

router.post("/login", loginLimiter, validate(loginSchema), login);

router.post(
  "/verify-email",
  verifyEmailLimiter,
  validate(verifyEmailSchema),
  verifyEmail,
);

router.post(
  "/resend-verification",
  resendVerificationLimiter,
  validate(resendVerificationSchema),
  resendVerification,
);

router.post(
  "/forgot-password",
  forgotPasswordLimiter,
  validate(forgotPasswordSchema),
  forgotPassword,
);

router.post(
  "/reset-password",
  resetPasswordLimiter,
  validate(resetPasswordSchema),
  resetPasswordController,
);

router.post("/refresh", loginLimiter, refresh);

router.post("/logout", logout);

router.post("/logout-all", authenticate, logoutAll);

router.get("/me", authenticate, me);
router.patch("/me", authenticate, parseOptionalProfileImage, validate(profileUpdateSchema), updateMe);
router.patch("/change-password", authenticate, validate(changePasswordSchema), changePassword);
router.get("/me/profile-image/:assetId/:variant", authenticate, profileImage);

export default router;
