import User from "../models/User.js";

export const hasActivePermission = (actor, permissionKey) => {
  if (!actor?.id && !actor?._id) return false;
  if (actor.status !== undefined && actor.status !== "ACTIVE") return false;
  if (!actor?.roleRef?.isActive) return false;
  if (actor.roleRef.name === "SUPER_ADMIN") return true;
  return Array.isArray(actor.roleRef.permissions)
    && actor.roleRef.permissions.some(
      (permission) => permission.key === permissionKey && permission.isActive === true,
    );
};

export const assertActivePermission = (actor, permissionKey) => {
  if (!hasActivePermission(actor, permissionKey)) {
    const error = new Error("You do not have permission to perform this action");
    error.statusCode = 403;
    throw error;
  }
};

export const findActiveUsersWithPermission = async (permissionKey) => {
  const users = await User.find({ status: "ACTIVE" })
    .select("_id role firstName lastName")
    .populate({
      path: "roleRef",
      select: "name isActive permissions",
      populate: { path: "permissions", select: "key isActive" },
    });

  return users.filter((user) => hasActivePermission(user, permissionKey));
};
