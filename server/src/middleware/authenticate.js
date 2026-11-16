import { verifyAccessToken } from "../services/token.service.js";
import User from "../models/User.js";
import RefreshToken from "../models/RefreshToken.js";
import Permission from "../models/Permission.js";
export const authenticate = async (req, res, next) => {
  try {
    const authorization = req.headers.authorization;

    if (!authorization) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const [scheme, token] = authorization.split(" ");

    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication format",
      });
    }

    const payload = verifyAccessToken(token);

    if (!payload?.sub || !payload?.sessionId)
      throw new Error("Invalid token session");
    const user = await User.findById(payload.sub)
      .select("role roleRef status tokenVersion")
      .populate({
        path: "roleRef",
        select: "name isActive permissions",
        populate: { path: "permissions", select: "key isActive" },
      });
    console.log("AUTH DIAGNOSTIC:", {
      userFound: Boolean(user),
      userStatus: user?.status,
      roleRefExists: Boolean(user?.roleRef),
      roleName: user?.roleRef?.name,
      roleActive: user?.roleRef?.isActive,
      tokenVersionMatches: payload.tokenVersion === (user?.tokenVersion ?? 0),
      tokenVersionInJWT: payload.tokenVersion,
      tokenVersionInDatabase: user?.tokenVersion ?? 0,
    });
    if (
      !user ||
      user.status !== "ACTIVE" ||
      !user.roleRef?.isActive ||
      payload.tokenVersion !== (user.tokenVersion ?? 0)
    )
      return res
        .status(401)
        .json({ success: false, message: "Invalid or expired token" });
    const activeSession = await RefreshToken.exists({
      user: user._id,
      familyId: payload.sessionId,
      tokenVersion: user.tokenVersion ?? 0,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    });
    if (!activeSession)
      return res.status(401).json({
        success: false,
        message: "Your login session is no longer valid",
      });
    req.user = {
      id: user._id.toString(),
      role: user.role,
      roleRef: {
        id: user.roleRef._id.toString(),
        name: user.roleRef.name,
        isActive: user.roleRef.isActive,
        permissions: user.roleRef.permissions.map((permission) => ({
          key: permission.key,
          isActive: permission.isActive,
        })),
      },
    };

    next();
  } catch (error) {
    console.error("AUTHENTICATION ERROR:", error.name, error.message);

    return res.status(401).json({
      success: false,
      message: "Invalid or expired token",
    });
  }
};
