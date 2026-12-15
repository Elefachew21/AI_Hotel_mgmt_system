import { hasActivePermission } from "../services/permission.service.js";

export const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action",
      });
    }

    next();
  };
};

export const authorizePermission = (requiredPermission) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  if (!req.user.roleRef || !req.user.roleRef.isActive) {
    return res.status(403).json({
      success: false,
      message: "Your role is not active or assigned",
    });
  }

  if (!hasActivePermission(req.user, requiredPermission)) {
    return res.status(403).json({
      success: false,
      message: "You do not have permission to perform this action",
    });
  }

  return next();
};

export const authorizeAnyPermission = (...requiredPermissions) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ success: false, message: "Authentication required" });
  if (!req.user.roleRef || !req.user.roleRef.isActive) return res.status(403).json({ success: false, message: "Your role is not active or assigned" });
  if (!requiredPermissions.some((permission) => hasActivePermission(req.user, permission))) {
    return res.status(403).json({ success: false, message: "You do not have permission to perform this action" });
  }
  return next();
};
