import mongoose from "mongoose";
import User from "../models/User.js";
import Role from "../models/Role.js";
import StaffCreationPolicy from "../models/StaffCreationPolicy.js";
import { hashPassword } from "./auth.service.js";
import { recordAuditEvent } from "./auditLog.service.js";
import { createError } from "../errors/appError.js";
import { deliverOtp } from "./otpDelivery.service.js";
const getUsers = async (page = 1, limit = 25) => {
  const currentPage = Math.max(1, Number.parseInt(page, 10) || 1);
  const pageSize = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100);

  const skip = (currentPage - 1) * pageSize;

  const [users, totalUsers] = await Promise.all([
    User.find()
      .select("-passwordHash")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(pageSize)
      .lean(),

    User.countDocuments(),
  ]);

  return {
    users,
    pagination: {
      totalUsers,
      currentPage,
      pageSize,
      totalPages: Math.ceil(totalUsers / pageSize),
      hasNextPage: currentPage * pageSize < totalUsers,
      hasPreviousPage: currentPage > 1,
    },
  };
};

const getUserById = async (userId) => {
  return User.findById(userId).select("-passwordHash");
};

const createStaff = async ({
  username,
  firstName,
  lastName,
  email,
  phone,
  password,
  roleId,
  actorId,
  requestId = null,
}) => {
  // 1. Validate the requested IDs.
  if (!mongoose.isValidObjectId(actorId)) {
    throw createError("Invalid acting user ID.", 401);
  }

  if (!mongoose.isValidObjectId(roleId)) {
    throw createError("Invalid target role ID.", 400);
  }

  const normalizedEmail = email.toLowerCase().trim();

  // 2. Execute account creation and audit logging
  // within the same MongoDB transaction.
  const user = await mongoose.connection.transaction(async (session) => {
    // Load the acting user and their current permissions.
    const actor = await User.findById(actorId)
      .select("status role roleRef")
      .populate({
        path: "roleRef",
        select: "name isActive permissions",
        populate: {
          path: "permissions",
          select: "key isActive",
        },
      })
      .session(session);

    if (
      !actor ||
      actor.status !== "ACTIVE" ||
      !actor.roleRef ||
      !actor.roleRef.isActive
    ) {
      throw createError("An active user with an active role is required.", 403);
    }

    const isSuperAdmin = actor.roleRef.name === "SUPER_ADMIN";

    // 3. Check the staff-creation permission.
    const hasCreatePermission =
      Array.isArray(actor.roleRef.permissions) &&
      actor.roleRef.permissions.some(
        (permission) =>
          permission.isActive === true &&
          permission.key === "users:create-staff",
      );

    if (!isSuperAdmin && !hasCreatePermission) {
      throw createError(
        "You are not authorized to create staff accounts.",
        403,
      );
    }

    // 4. Find the active staff-creation policy.
    const policy = await StaffCreationPolicy.findOne({
      actorRole: actor.roleRef._id,
      isActive: true,
    }).session(session);

    if (!policy) {
      throw createError(
        "No active staff-creation policy exists for your role.",
        403,
      );
    }

    // 5. Find and validate the requested target role.
    const targetRole = await Role.findById(roleId).session(session);

    if (!targetRole || !targetRole.isActive) {
      throw createError("Selected role does not exist or is inactive.", 400);
    }

    // 6. Protect the role hierarchy.
    if (targetRole.name === "SUPER_ADMIN") {
      throw createError(
        "Super Admin accounts cannot be created through staff creation.",
        403,
      );
    }

    if (!isSuperAdmin && targetRole.name === "MANAGER") {
      throw createError(
        "Only a Super Admin can create a Manager account.",
        403,
      );
    }

    // 7. Enforce the staff-creation policy.
    const targetIsAllowed =
      isSuperAdmin && policy.allowAllActiveRoles === true
        ? true
        : policy.allowAllActiveRoles !== true &&
          policy.allowedTargetRoles.some(
            (allowedRoleId) => String(allowedRoleId) === String(targetRole._id),
          );

    if (!targetIsAllowed) {
      throw createError(
        "Your staff-creation policy does not allow assigning this role.",
        403,
      );
    }

    // 8. Check whether the email already exists.
    const existingUser = await User.findOne({
      email: normalizedEmail,
    }).session(session);

    if (existingUser) {
      throw createError("Email is already registered.", 409);
    }

    // 9. Hash the password.
    const passwordHash = await hashPassword(password);

    // 10. Create the staff account.
    const [user] = await User.create(
      [
        {
          username,
          firstName,
          lastName,
          email: normalizedEmail,
          phone,
          passwordHash,
          emailVerified: false,
          role: targetRole.name,
          roleRef: targetRole._id,
          status: "ACTIVE",
        },
      ],
      { session },
    );

    // 11. Record the audit event in the same transaction.
    await recordAuditEvent({
      actor: actor._id,
      actorRole: actor.roleRef.name,
      action: "users.staff_created",
      resourceType: "User",
      resourceId: user._id,
      outcome: "SUCCESS",
      requestId,
      details: {
        username: user.username,
        assignedRole: targetRole.name,
      },
      session,
    });

    return user;
  });

  // The transaction has committed successfully.
  // Send the staff verification OTP outside the transaction.
  let verificationEmailSent = false;

  try {
    await deliverOtp({
      userId: user._id,
      email: user.email,
      purpose: "STAFF_EMAIL_VERIFICATION",
    });

    verificationEmailSent = true;
  } catch (error) {
    // The staff account already exists. Do not undo account creation.
    console.error(
      "Staff account created, but verification email delivery failed.",
      { userId: user._id.toString() },
    );
  }

  return {
    user,
    verificationEmailSent,
  };
};

export { getUsers, getUserById, createStaff };
