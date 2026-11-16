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

  const role = req.user.roleRef;

  if (!role || !role.isActive) {
    return res.status(403).json({
      success: false,
      message: "Your role is not active or assigned",
    });
  }

  // SUPER_ADMIN bypass
  if (role.name === "SUPER_ADMIN") {
    return next();
  }

  const hasPermission =
    Array.isArray(role.permissions) &&
    role.permissions.some(
      (permission) =>
        permission.key === requiredPermission && permission.isActive === true,
    );

  if (!hasPermission) {
    return res.status(403).json({
      success: false,
      message: "You do not have permission to perform this action",
    });
  }

  return next();
};
