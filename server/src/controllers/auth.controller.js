import {
  createUser,
  findUserByEmail,
  comparePassword,
  getAuthenticatedProfile,
  updateAuthenticatedProfile,
  changeAuthenticatedPassword,
} from "../services/auth.service.js";
import { generateAccessToken } from "../services/token.service.js";
import {
  createRefreshSession,
  revokeRefreshToken,
  revokeAllRefreshSessions,
} from "../services/refreshToken.service.js";
import User from "../models/User.js";
import MediaReference from "../models/MediaReference.js";
import { readMediaAsset } from "../media/delivery/media.delivery.service.js";

import { rotateRefreshToken } from "../services/refreshToken.service.js";
import { deliverOtp } from "../services/otpDelivery.service.js";
import { verifyOtp } from "../services/otp.service.js";
import {
  requestPasswordReset,
  resetPassword as resetPasswordService,
} from "../services/passwordReset.service.js";

const register = async (req, res, next) => {
  try {
    // the registration logic go here
    const user = await createUser(req.body);
    res.status(201).json({
      success: true,
      message: "Registration successful !!!",
      data: {
        user: {
          id: user._id,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          status: user.status,
          createdAt: user.createdAt,
        },
      },
    });
    await deliverOtp({
      userId: user._id,
      email: user.email,
      purpose: "GUEST_REGISTRATION",
    });
  } catch (error) {
    next(error);
  }
};
const login = async (req, res, next) => {
  try {
    // the login logic go here
    const { email, password } = req.body;
    const user = await findUserByEmail(email);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalide Email Or Password",
      });
    }
    if (user.status !== "ACTIVE") {
      return res.status(403).json({
        success: false,
        message: "Account is not Active",
      });
    }
    const passwordMatches = await comparePassword(password, user.passwordHash);
    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: "Invalide Email or Password",
      });
    }
    if (user.emailVerified !== true) {
      return res.status(403).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email before logging in.",
      });
    }
    user.lastLoginAt = new Date();
    await user.save();

    const { refreshToken, sessionId } = await createRefreshSession(user);
    const accessToken = generateAccessToken(user, sessionId);
    res.status(200).json({
      success: true,
      message: "Login Successful !",
      data: {
        accessToken,
        refreshToken,
        user: {
          id: user._id,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          status: user.status,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

const logout = async (req, res, next) => {
  try {
    const revoked = await revokeRefreshToken(req.body?.refreshToken);
    return res.status(revoked ? 200 : 401).json({
      success: revoked,
      message: revoked ? "Logout completed" : "Invalid refresh token",
    });
  } catch (error) {
    next(error);
  }
};

const logoutAll = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("tokenVersion");
    if (!user)
      return res
        .status(401)
        .json({ success: false, message: "User account not found" });
    await revokeAllRefreshSessions(user._id);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();
    return res
      .status(200)
      .json({ success: true, message: "Logged out from all sessions" });
  } catch (error) {
    next(error);
  }
};

const verifyEmail = async (req, res, next) => {
  try {
    const email = req.body.email.trim().toLowerCase();

    const user = await User.findOne({ email }).populate({
      path: "roleRef",
      select: "name isActive",
    });

    if (!user || user.status !== "ACTIVE") {
      return res.status(400).json({
        success: false,
        message: "Unable to verify this account.",
      });
    }

    if (user.emailVerified === true) {
      return res.status(200).json({
        success: true,
        message: "Email is already verified.",
      });
    }

    if (!user.roleRef || user.roleRef.isActive !== true) {
      return res.status(403).json({
        success: false,
        message: "Your assigned role is inactive.",
      });
    }

    const purpose =
      user.roleRef.name === "GUEST"
        ? "GUEST_REGISTRATION"
        : "STAFF_EMAIL_VERIFICATION";

    await verifyOtp({
      userId: user._id,
      email,
      purpose,
      code: req.body.code,
    });

    user.emailVerified = true;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Email verified successfully.",
    });
  } catch (error) {
    next(error);
  }
};

const resendVerification = async (req, res, next) => {
  try {
    const email = req.body.email.trim().toLowerCase();

    const user = await User.findOne({ email }).populate({
      path: "roleRef",
      select: "name isActive",
    });

    // Use a generic response to avoid revealing account existence.
    const response = {
      success: true,
      message: "If verification is required, a code will be sent.",
    };

    if (
      !user ||
      user.status !== "ACTIVE" ||
      user.emailVerified === true ||
      !user.roleRef ||
      user.roleRef.isActive !== true
    ) {
      return res.status(200).json(response);
    }

    const purpose =
      user.roleRef.name === "GUEST"
        ? "GUEST_REGISTRATION"
        : "STAFF_EMAIL_VERIFICATION";

    await deliverOtp({
      userId: user._id,
      email,
      purpose,
    });

    return res.status(200).json(response);
  } catch (error) {
    next(error);
  }
};

const forgotPassword = async (req, res, next) => {
  try {
    const result = await requestPasswordReset(req.body.email);

    return res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
};

const resetPasswordController = async (req, res, next) => {
  try {
    const result = await resetPasswordService({
      email: req.body.email,
      code: req.body.code,
      password: req.body.password,
    });

    return res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
};

const refresh = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;

    if (typeof refreshToken !== "string" || !refreshToken.trim()) {
      return res.status(400).json({
        success: false,
        message: "Refresh token is required.",
      });
    }

    const rotated = await rotateRefreshToken(refreshToken);

    const user = await User.findById(rotated.userId).select(
      "role status tokenVersion emailVerified",
    );

    if (!user || user.status !== "ACTIVE" || user.emailVerified !== true) {
      await revokeRefreshToken(rotated.refreshToken);

      return res.status(401).json({
        success: false,
        message: "Your session is no longer valid. Please log in again.",
      });
    }

    const accessToken = generateAccessToken(user, rotated.sessionId);

    return res.status(200).json({
      success: true,
      accessToken,
      refreshToken: rotated.refreshToken,
    });
  } catch (error) {
    next(error);
  }
};

const me = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id)
      .select("firstName lastName email phone status roleRef")
      .populate({
        path: "roleRef",
        select: "name isActive permissions",
        populate: { path: "permissions", select: "key isActive" },
      });

    if (!user || user.status !== "ACTIVE" || !user.roleRef?.isActive) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired token",
      });
    }

    const profile = await getAuthenticatedProfile(req.user.id);
    return res.status(200).json({
      success: true,
      data: {
        user: {
          ...profile,
        },
        role: {
          id: user.roleRef._id,
          name: user.roleRef.name,
        },
        permissions: user.roleRef.permissions
          .filter((permission) => permission.isActive)
          .map((permission) => permission.key),
      },
    });
  } catch (error) {
    next(error);
  }
};

const updateMe = async (req, res, next) => {
  try {
    const profile = await updateAuthenticatedProfile({ userId: req.user.id, data: req.body, file: req.profileImageFile });
    return res.status(200).json({ success: true, message: "Profile updated successfully", data: { user: profile } });
  } catch (error) { return next(error); }
};

const changePassword = async (req, res, next) => {
  try {
    const result = await changeAuthenticatedPassword({ userId: req.user.id, currentPassword: req.body.currentPassword, newPassword: req.body.newPassword });
    return res.status(200).json({ success: true, message: result.message });
  } catch (error) { return next(error); }
};

const profileImage = async (req, res, next) => {
  try {
    const reference = await MediaReference.findOne({ mediaAsset: req.params.assetId, ownerType: "User", ownerId: req.user.id, purpose: "PROFILE_IMAGE" }).lean();
    if (!reference) return res.status(404).json({ success: false, message: "Profile image not found" });
    const result = await readMediaAsset(reference.mediaAsset, req.params.variant || "DISPLAY");
    res.set("Content-Type", result.variant.mimeType);
    res.set("Cache-Control", "private, max-age=300");
    return res.send(result.buffer);
  } catch (error) { return next(error); }
};

export {
  register,
  login,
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
};
