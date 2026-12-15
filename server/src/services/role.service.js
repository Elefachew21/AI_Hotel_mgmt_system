import mongoose from "mongoose";
import User from "../models/User.js";
import { recordAuditEvent } from "./auditLog.service.js";
import { invalidateUsersSockets } from "../realtime/socket.registry.js";

import Role from "../models/Role.js";
import Permission from "../models/Permission.js";
import DelegationPolicy from "../models/DelegationPolicy.js";
import { createError } from "../errors/appError.js";
const getActiveActor = async (actorId, session = null) => {
  if (!mongoose.isValidObjectId(actorId)) {
    throw createError("Invalid actor ID", 400);
  }

  let query = User.findById(actorId).select("status roleRef");

  if (session) {
    query = query.session(session);
  }

  const actor = await query.populate({
    path: "roleRef",
    select: "name isActive permissions",
    populate: {
      path: "permissions",
      select: "key isActive",
    },
  });

  if (
    !actor ||
    actor.status !== "ACTIVE" ||
    !actor.roleRef ||
    !actor.roleRef.isActive
  ) {
    throw createError("Active user with an active role is required", 403);
  }

  return actor;
};

const hasPermission = (actor, permissionKey) =>
  actor.roleRef.permissions.some(
    (permission) => permission.key === permissionKey && permission.isActive,
  );

const requirePermission = (actor, permissionKey) => {
  if (actor.roleRef.name === "SUPER_ADMIN") {
    return;
  }

  if (!hasPermission(actor, permissionKey)) {
    throw createError(
      `You are not authorized to perform this operation: ${permissionKey}`,
      403,
    );
  }
};

const getActivePermissions = async (permissionIds, session = null) => {
  if (!Array.isArray(permissionIds)) {
    throw createError("permissions must be an array of permission IDs", 400);
  }

  const ids = permissionIds.map(String);

  if (ids.some((id) => !mongoose.isValidObjectId(id))) {
    throw createError("One or more permission IDs are invalid", 400);
  }

  if (new Set(ids).size !== ids.length) {
    throw createError("Duplicate permission IDs are not allowed", 400);
  }

  if (ids.length === 0) {
    return [];
  }

  let query = Permission.find({
    _id: { $in: ids },
    isActive: true,
  }).select("_id key isActive");

  if (session) query = query.session(session);

  const permissions = await query;

  if (permissions.length !== ids.length) {
    throw createError(
      "One or more permissions do not exist or are inactive",
      400,
    );
  }

  return permissions;
};

const enforceDelegationPolicy = async (actor, permissions, session = null) => {
  if (actor.roleRef.name === "SUPER_ADMIN") {
    return;
  }

  let query = DelegationPolicy.findOne({
    actorRole: actor.roleRef._id,
    isActive: true,
  }).populate({
    path: "delegablePermissions",
    select: "key isActive",
  });

  if (session) query = query.session(session);

  const policy = await query;

  if (!policy) {
    throw createError("No active delegation policy exists for your role", 403);
  }

  const allowedKeys = new Set(
    policy.delegablePermissions
      .filter((permission) => permission.isActive)
      .map((permission) => permission.key),
  );

  const forbidden = permissions
    .map((permission) => permission.key)
    .filter((key) => !allowedKeys.has(key));

  if (forbidden.length > 0) {
    throw createError(
      `You cannot delegate these permissions: ${forbidden.join(", ")}`,
      403,
    );
  }
};

const enforceDelegationChange = async (actor, previousPermissions, nextPermissions, session = null) => {
  if (actor.roleRef.name === "SUPER_ADMIN") return;
  let query = DelegationPolicy.findOne({ actorRole: actor.roleRef._id, isActive: true }).populate({ path: "delegablePermissions", select: "key isActive" });
  if (session) query = query.session(session);
  const policy = await query;
  if (!policy) throw createError("No active delegation policy exists for your role", 403);
  const allowed = new Set(policy.delegablePermissions.filter((permission) => permission.isActive).map((permission) => permission.key));
  const previous = new Set(previousPermissions.map((permission) => permission.key));
  const next = new Set(nextPermissions.map((permission) => permission.key));
  const unauthorizedChanges = [...new Set([...previous].filter((key) => !next.has(key)).concat([...next].filter((key) => !previous.has(key))))].filter((key) => !allowed.has(key));
  if (unauthorizedChanges.length) throw createError(`You cannot change these permissions: ${unauthorizedChanges.join(", ")}`, 403);
};

const validateRoleName = (name) => {
  if (typeof name !== "string" || !name.trim()) {
    throw createError("Role name is required", 400);
  }

  const normalizedName = name.trim().toUpperCase();

  if (!/^[A-Z][A-Z0-9_]*$/.test(normalizedName)) {
    throw createError(
      "Role name must use uppercase letters, numbers, and underscores",
      400,
    );
  }

  return normalizedName;
};

const createRole = async ({
  actorId,
  name,
  displayName,
  description = "",
  permissionIds = [],
  requestId = null,
}) => {
  try {
    return await mongoose.connection.transaction(async (session) => {
      const actor = await getActiveActor(actorId, session);

      requirePermission(actor, "roles:create");
      requirePermission(actor, "roles:manage-permissions");

      const normalizedName = validateRoleName(name);

      if (normalizedName === "SUPER_ADMIN") {
        throw createError(
          "SUPER_ADMIN cannot be created as a custom role",
          403,
        );
      }

      if (typeof displayName !== "string" || !displayName.trim()) {
        throw createError("Role displayName is required", 400);
      }

      if (actor.roleRef.name === "MANAGER" && normalizedName === "MANAGER") {
        throw createError("Managers cannot create another MANAGER role", 403);
      }

      const existingRole = await Role.findOne({
        name: normalizedName,
      }).session(session);

      if (existingRole) {
        throw createError("A role with this name already exists", 409);
      }

      const permissions = await getActivePermissions(permissionIds, session);

      await enforceDelegationPolicy(actor, permissions, session);

      const [role] = await Role.create(
        [
          {
            name: normalizedName,
            displayName: displayName.trim(),
            description:
              typeof description === "string" ? description.trim() : "",
            permissions: permissions.map((permission) => permission._id),
            isSystemRole: false,
            isActive: true,
            createdBy: actor._id,
          },
        ],
        { session },
      );

      await recordAuditEvent({
        actor: actor._id,
        actorRole: actor.roleRef.name,
        action: "roles.created",
        resourceType: "Role",
        resourceId: role._id,
        outcome: "SUCCESS",
        requestId,
        details: {
          roleName: role.name,
          displayName: role.displayName,
          permissionKeys: permissions.map((permission) => permission.key),
        },
        session,
      });

      return role;
    });
  } catch (error) {
    if (error.code === 11000) {
      throw createError("A role with this name already exists", 409);
    }

    throw error;
  }
};

const updateRolePermissions = async ({
  actorId,
  roleId,
  permissionIds,
  requestId = null,
}) => {
  if (!mongoose.isValidObjectId(roleId)) {
    throw createError("Invalid role ID", 400);
  }

  const updatedRole = await mongoose.connection.transaction(async (session) => {
    const actor = await getActiveActor(actorId, session);

    requirePermission(actor, "roles:update");
    requirePermission(actor, "roles:manage-permissions");

    const targetRole = await Role.findById(roleId).session(session);

    if (!targetRole) {
      throw createError("Role not found", 404);
    }

    if (
      targetRole.name === "SUPER_ADMIN" &&
      actor.roleRef.name !== "SUPER_ADMIN"
    ) {
      throw createError(
        "Only Super Admin can modify the SUPER_ADMIN role",
        403,
      );
    }

    if (
      actor.roleRef.name !== "SUPER_ADMIN" &&
      actor.roleRef.name !== "MANAGER" &&
      (targetRole.isSystemRole ||
        targetRole.name === "SUPER_ADMIN" ||
        targetRole.name === "MANAGER")
    ) {
      throw createError(
        "Only Super Admins and Managers can modify permissions of system roles",
        403,
      );
    }

    const previousPermissionIds = targetRole.permissions.map((id) =>
      id.toString(),
    );

    const previousPermissions = await Permission.find({
      _id: { $in: previousPermissionIds },
    })
      .select("key")
      .session(session);

    const permissions = await getActivePermissions(permissionIds, session);

    await enforceDelegationChange(actor, previousPermissions, permissions, session);

    const previousKeys = new Set(
      previousPermissions.map((permission) => permission.key),
    );

    const nextKeys = new Set(permissions.map((permission) => permission.key));

    const permissionsAdded = [...nextKeys].filter(
      (key) => !previousKeys.has(key),
    );

    const permissionsRemoved = [...previousKeys].filter(
      (key) => !nextKeys.has(key),
    );

    targetRole.permissions = permissions.map((permission) => permission._id);

    targetRole.updatedBy = actor._id;

    await targetRole.save({ session });

    await recordAuditEvent({
      actor: actor._id,
      actorRole: actor.roleRef.name,
      action: "roles.permissions_updated",
      resourceType: "Role",
      resourceId: targetRole._id,
      outcome: "SUCCESS",
      requestId,
      details: {
        roleName: targetRole.name,
        permissionsAdded,
        permissionsRemoved,
      },
      session,
    });

    return targetRole;
  });

  await updatedRole.populate("updatedBy", "username firstName lastName email");

  const affectedUsers = await User.find({ roleRef: updatedRole._id }).select("_id");
  invalidateUsersSockets(affectedUsers.map((user) => user._id));

  return updatedRole;
};

const updateRoleDetails = async ({ actorId, roleId, name, displayName, description = "", requestId = null }) => {
  if (!mongoose.isValidObjectId(roleId)) throw createError("Invalid role ID", 400);
  const updatedRole = await mongoose.connection.transaction(async (session) => {
    const actor = await getActiveActor(actorId, session);
    requirePermission(actor, "roles:update");
    const role = await Role.findById(roleId).session(session);
    if (!role) throw createError("Role not found", 404);
    if (role.isSystemRole) throw createError("System roles cannot be renamed or edited", 403);
    const normalizedName = validateRoleName(name);
    if (normalizedName !== role.name && await Role.exists({ name: normalizedName }).session(session)) throw createError("A role with this name already exists", 409);
    if (typeof displayName !== "string" || !displayName.trim()) throw createError("Role displayName is required", 400);
    const previous = { name: role.name, displayName: role.displayName, description: role.description || "" };
    role.name = normalizedName; role.displayName = displayName.trim(); role.description = typeof description === "string" ? description.trim() : ""; role.updatedBy = actor._id;
    await role.save({ session });
    await recordAuditEvent({ actor: actor._id, actorRole: actor.roleRef.name, action: "roles.details_updated", resourceType: "Role", resourceId: role._id, outcome: "SUCCESS", requestId, details: { previous, name: role.name, displayName: role.displayName }, session });
    return role;
  });
  const affectedUsers = await User.find({ roleRef: updatedRole._id }).select("_id"); invalidateUsersSockets(affectedUsers.map((user) => user._id)); return updatedRole;
};

const listRoles = async ({ actorId }) => {
  const actor = await getActiveActor(actorId);

  requirePermission(actor, "roles:read");

  return Role.find()
    .populate({
      path: "permissions",
      select: "key name module description isActive",
    })
    .populate({
      path: "createdBy",
      select: "username firstName lastName",
    })
    .sort({ name: 1 });
};

const getRoleById = async ({ actorId, roleId }) => {
  const actor = await getActiveActor(actorId);

  requirePermission(actor, "roles:read");

  if (!mongoose.isValidObjectId(roleId)) {
    throw createError("Invalid role ID", 400);
  }

  const role = await Role.findById(roleId)
    .populate({
      path: "permissions",
      select: "key name module description isActive",
    })
    .populate({
      path: "createdBy",
      select: "username firstName lastName",
    });

  if (!role) {
    throw createError("Role not found", 404);
  }

  return role;
};

const updateRoleStatus = async ({
  actorId,
  roleId,
  isActive,
  requestId = null,
}) => {
  if (!mongoose.isValidObjectId(roleId)) {
    throw createError("Invalid role ID", 400);
  }

  if (typeof isActive !== "boolean") {
    throw createError("isActive must be a boolean", 400);
  }

  const updatedRole = await mongoose.connection.transaction(async (session) => {
    const actor = await getActiveActor(actorId, session);

    requirePermission(actor, "roles:update");

    const role = await Role.findById(roleId).session(session);

    if (!role) {
      throw createError("Role not found", 404);
    }

    if (!isActive && role.isDeactivationProtected) {
      throw createError("This role is protected from deactivation", 403);
    }

    if (!isActive) {
      const assignedActiveUser = await User.exists({
        roleRef: role._id,
        status: "ACTIVE",
      }).session(session);

      if (assignedActiveUser) {
        throw createError(
          "Reassign active users before deactivating this role",
          409,
        );
      }
    }

    const previousIsActive = role.isActive;

    // Avoid creating duplicate audit events for a no-op.
    if (previousIsActive === isActive) {
      return role;
    }

    role.isActive = isActive;
    role.updatedBy = actor._id;

    await role.save({ session });

    await recordAuditEvent({
      actor: actor._id,
      actorRole: actor.roleRef.name,
      action: "roles.status_updated",
      resourceType: "Role",
      resourceId: role._id,
      outcome: "SUCCESS",
      requestId,
      details: {
        roleName: role.name,
        previousIsActive,
        newIsActive: isActive,
      },
      session,
    });

    return role;
  });

  const affectedUsers = await User.find({ roleRef: updatedRole._id }).select("_id");
  invalidateUsersSockets(affectedUsers.map((user) => user._id));
  return updatedRole;
};

export {
  createRole,
  updateRolePermissions,
  updateRoleDetails,
  listRoles,
  getRoleById,
  updateRoleStatus,
};
