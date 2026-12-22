import mongoose from 'mongoose';
import User from '../models/User.js';
import Role from '../models/Role.js';
import StaffCreationPolicy from '../models/StaffCreationPolicy.js';
import { hashPassword } from './auth.service.js';
import { recordAuditEvent } from './auditLog.service.js';
import { createError } from '../errors/appError.js';
import { deliverOtp } from './otpDelivery.service.js';
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getUsers = async ({
  page = 1,
  limit = 25,
  search = '',
  role = '',
  status = '',
  accountType = '',
  emailVerified = '',
} = {}) => {
  const currentPage = Math.max(1, Number.parseInt(page, 10) || 1);
  const pageSize = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100);
  const normalizedSearch =
    typeof search === 'string' ? search.trim().slice(0, 100) : '';
  const normalizedRole =
    typeof role === 'string' ? role.trim().toUpperCase() : '';
  const normalizedStatus =
    typeof status === 'string' ? status.trim().toUpperCase() : '';
  const normalizedAccountType =
    typeof accountType === 'string' ? accountType.trim().toLowerCase() : '';
  const filters = {};
  const andFilters = [];

  if (normalizedSearch) {
    const expression = escapeRegex(normalizedSearch);
    andFilters.push({
      $or: [
        { firstName: { $regex: expression, $options: 'i' } },
        { lastName: { $regex: expression, $options: 'i' } },
        { email: { $regex: expression, $options: 'i' } },
        { phone: { $regex: expression, $options: 'i' } },
        {
          $expr: {
            $regexMatch: {
              input: { $concat: ['$firstName', ' ', '$lastName'] },
              regex: expression,
              options: 'i',
            },
          },
        },
      ],
    });
  }

  if (normalizedRole) andFilters.push({ role: normalizedRole });
  if (normalizedStatus) andFilters.push({ status: normalizedStatus });
  if (normalizedAccountType === 'guest') andFilters.push({ role: 'GUEST' });
  if (normalizedAccountType === 'staff')
    andFilters.push({ role: { $ne: 'GUEST' } });
  if (emailVerified === 'true' || emailVerified === 'false') {
    andFilters.push({ emailVerified: emailVerified === 'true' });
  }
  if (andFilters.length) filters.$and = andFilters;

  const skip = (currentPage - 1) * pageSize;

  const [users, totalUsers] = await Promise.all([
    User.find(filters)
      .select('-passwordHash')
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(pageSize)
      .lean(),

    User.countDocuments(filters),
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
  return User.findById(userId).select('-passwordHash');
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
    throw createError('Invalid acting user ID.', 401);
  }

  if (!mongoose.isValidObjectId(roleId)) {
    throw createError('Invalid target role ID.', 400);
  }

  const normalizedEmail = email.toLowerCase().trim();

  // 2. Execute account creation and audit logging
  // within the same MongoDB transaction.
  const user = await mongoose.connection.transaction(async (session) => {
    // Load the acting user and their current permissions.
    const actor = await User.findById(actorId)
      .select('status role roleRef')
      .populate({
        path: 'roleRef',
        select: 'name isActive permissions',
        populate: {
          path: 'permissions',
          select: 'key isActive',
        },
      })
      .session(session);

    if (
      !actor ||
      actor.status !== 'ACTIVE' ||
      !actor.roleRef ||
      !actor.roleRef.isActive
    ) {
      throw createError('An active user with an active role is required.', 403);
    }

    const isSuperAdmin = actor.roleRef.name === 'SUPER_ADMIN';

    // 3. Check the staff-creation permission.
    const hasCreatePermission =
      Array.isArray(actor.roleRef.permissions) &&
      actor.roleRef.permissions.some(
        (permission) =>
          permission.isActive === true &&
          permission.key === 'users:create-staff',
      );

    if (!isSuperAdmin && !hasCreatePermission) {
      throw createError(
        'You are not authorized to create staff accounts.',
        403,
      );
    }

    // 4. Find the active staff-creation policy for non-Super-Admin actors.
    // Super Admins may assign any active eligible role without a policy.
    const policy = isSuperAdmin
      ? null
      : await StaffCreationPolicy.findOne({
          actorRole: actor.roleRef._id,
          isActive: true,
        }).session(session);

    if (!isSuperAdmin && !policy) {
      throw createError(
        'No active staff-creation policy exists for your role.',
        403,
      );
    }

    // 5. Find and validate the requested target role.
    const targetRole = await Role.findById(roleId).session(session);

    if (!targetRole || !targetRole.isActive) {
      throw createError('Selected role does not exist or is inactive.', 400);
    }

    // 6. Protect the role hierarchy.
    if (targetRole.name === 'SUPER_ADMIN') {
      throw createError(
        'Super Admin accounts cannot be created through staff creation.',
        403,
      );
    }

    if (!isSuperAdmin && targetRole.name === 'MANAGER') {
      throw createError(
        'Only a Super Admin can create a Manager account.',
        403,
      );
    }

    // 7. Enforce the staff-creation policy.
    const targetIsAllowed = isSuperAdmin
      ? targetRole.name !== 'GUEST'
      : policy.allowAllActiveRoles === true ||
        policy.allowedTargetRoles.some(
          (allowedRoleId) => String(allowedRoleId) === String(targetRole._id),
        );

    if (!targetIsAllowed) {
      throw createError(
        'Your staff-creation policy does not allow assigning this role.',
        403,
      );
    }

    // 8. Check whether the email already exists.
    const existingUser = await User.findOne({
      email: normalizedEmail,
    }).session(session);

    if (existingUser) {
      throw createError('Email is already registered.', 409);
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
          status: 'ACTIVE',
        },
      ],
      { session },
    );

    // 11. Record the audit event in the same transaction.
    await recordAuditEvent({
      actor: actor._id,
      actorRole: actor.roleRef.name,
      action: 'users.staff_created',
      resourceType: 'User',
      resourceId: user._id,
      outcome: 'SUCCESS',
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
      purpose: 'STAFF_EMAIL_VERIFICATION',
    });

    verificationEmailSent = true;
  } catch (error) {
    // The staff account already exists. Do not undo account creation.
    console.error(
      'Staff account created, but verification email delivery failed.',
      { userId: user._id.toString() },
    );
  }

  return {
    user,
    verificationEmailSent,
  };
};
const updateStaff = async ({ userId, actorId, updates, requestId = null }) => {
  if (!mongoose.isValidObjectId(userId)) {
    throw createError('Invalid staff user ID.', 400);
  }

  const allowedFields = [
    'username',
    'firstName',
    'lastName',
    'phone',
    'roleId',
    'status',
  ];

  const requestedFields = Object.keys(updates);

  if (
    requestedFields.length === 0 ||
    requestedFields.some((field) => !allowedFields.includes(field))
  ) {
    throw createError('Invalid or empty staff update.', 400);
  }

  return mongoose.connection.transaction(async (session) => {
    // 1. Load the acting user and their current permissions.
    const actor = await User.findById(actorId)
      .populate({
        path: 'roleRef',
        populate: {
          path: 'permissions',
          select: 'key isActive',
        },
      })
      .session(session);

    if (
      !actor ||
      actor.status !== 'ACTIVE' ||
      !actor.roleRef ||
      !actor.roleRef.isActive
    ) {
      throw createError('Active staff account and role are required.', 403);
    }

    const isSuperAdmin = actor.roleRef.name === 'SUPER_ADMIN';

    const hasPermission = (permissionKey) =>
      isSuperAdmin ||
      actor.roleRef.permissions?.some(
        (permission) => permission.isActive && permission.key === permissionKey,
      );

    // 2. Check permissions for the requested changes.
    const profileFields = ['username', 'firstName', 'lastName', 'phone'];

    if (
      profileFields.some((field) => requestedFields.includes(field)) &&
      !hasPermission('users:update')
    ) {
      throw createError(
        'You do not have permission to update staff profiles.',
        403,
      );
    }

    if (
      requestedFields.includes('roleId') &&
      !hasPermission('users:change-role')
    ) {
      throw createError(
        'You do not have permission to change staff roles.',
        403,
      );
    }

    if (
      requestedFields.includes('status') &&
      !hasPermission('users:change-status')
    ) {
      throw createError(
        'You do not have permission to change staff status.',
        403,
      );
    }

    // 3. Find the staff member being updated.
    const target = await User.findById(userId).session(session);

    if (!target) {
      throw createError('Staff user not found.', 404);
    }

    const targetRole = await Role.findById(target.roleRef).session(session);

    if (!targetRole || !targetRole.isActive) {
      throw createError("The staff member's role is unavailable.", 409);
    }

    // 4. Protect SUPER_ADMIN accounts.
    if (targetRole.name === 'SUPER_ADMIN' && !isSuperAdmin) {
      throw createError(
        'Only a SUPER_ADMIN can modify a SUPER_ADMIN account.',
        403,
      );
    }

    // 5. Prevent users from locking themselves out.
    if (
      String(target._id) === String(actor._id) &&
      (requestedFields.includes('roleId') || requestedFields.includes('status'))
    ) {
      throw createError(
        'You cannot change your own role or account status here.',
        403,
      );
    }

    const changes = {};

    // 6. Update profile fields.
    for (const field of profileFields) {
      if (requestedFields.includes(field) && target[field] !== updates[field]) {
        changes[field] = {
          from: target[field] ?? null,
          to: updates[field],
        };

        target[field] = updates[field];
      }
    }

    // 7. Change the staff member's role.
    if (requestedFields.includes('roleId')) {
      if (!mongoose.isValidObjectId(updates.roleId)) {
        throw createError('Invalid role ID.', 400);
      }

      const newRole = await Role.findById(updates.roleId).session(session);

      if (!newRole || !newRole.isActive) {
        throw createError('The selected role is unavailable.', 400);
      }

      // Never grant SUPER_ADMIN through this endpoint.
      if (newRole.name === 'SUPER_ADMIN') {
        throw createError(
          'The SUPER_ADMIN role cannot be assigned through staff updates.',
          403,
        );
      }

      if (newRole.name === 'GUEST') {
        throw createError(
          'The GUEST role cannot be assigned through staff updates.',
          403,
        );
      }

      // Only SUPER_ADMIN may assign MANAGER.
      if (newRole.name === 'MANAGER' && !isSuperAdmin) {
        throw createError(
          'Only a SUPER_ADMIN can assign the MANAGER role.',
          403,
        );
      }

      // Super Admins do not require a staff-role assignment policy.
      const staffPolicy = isSuperAdmin
        ? null
        : await StaffCreationPolicy.findOne({
            actorRole: actor.roleRef._id,
            isActive: true,
          }).session(session);

      if (!isSuperAdmin && !staffPolicy) {
        throw createError(
          'Your role has no active staff-role assignment policy.',
          403,
        );
      }

      const canAssignRole =
        isSuperAdmin ||
        staffPolicy.allowAllActiveRoles === true ||
        staffPolicy.allowedTargetRoles.some(
          (allowedRoleId) => String(allowedRoleId) === String(newRole._id),
        );

      if (!canAssignRole) {
        throw createError(
          'Your staff-role assignment policy does not allow this role.',
          403,
        );
      }

      // Keep roleRef and the legacy role field synchronized.
      if (String(target.roleRef) !== String(newRole._id)) {
        changes.role = {
          from: targetRole.name,
          to: newRole.name,
        };

        target.roleRef = newRole._id;
        target.role = newRole.name;
      }
    }

    // 8. Change account status.
    if (requestedFields.includes('status')) {
      const newStatus = updates.status;

      if (targetRole.name === 'SUPER_ADMIN' && newStatus !== 'ACTIVE') {
        throw createError(
          'A SUPER_ADMIN account cannot be deactivated or suspended here.',
          403,
        );
      }

      if (target.status !== newStatus) {
        changes.status = {
          from: target.status,
          to: newStatus,
        };

        target.status = newStatus;
      }
    }

    // 9. Avoid unnecessary database writes and audit events.
    if (Object.keys(changes).length === 0) {
      return target;
    }

    // 10. Save the user.
    await target.save({ session });

    // 11. Record the update in the same transaction.
    await recordAuditEvent({
      actor: actor._id,
      actorRole: actor.roleRef.name,
      action: 'users.staff_updated',
      resourceType: 'User',
      resourceId: target._id,
      outcome: 'SUCCESS',
      requestId,
      details: { changes },
      session,
    });

    return target;
  });
};

export const getAssignableStaffRoles = async (actorId) => {
  if (!mongoose.isValidObjectId(actorId))
    throw createError('Invalid acting user ID.', 401);
  const actor = await User.findById(actorId)
    .select('status roleRef')
    .populate({
      path: 'roleRef',
      select: 'name isActive permissions',
      populate: { path: 'permissions', select: 'key isActive' },
    });
  if (!actor || actor.status !== 'ACTIVE' || !actor.roleRef?.isActive)
    throw createError('An active user with an active role is required.', 403);
  const isSuperAdmin = actor.roleRef.name === 'SUPER_ADMIN';
  if (
    !isSuperAdmin &&
    !actor.roleRef.permissions.some(
      (permission) =>
        permission.isActive && permission.key === 'users:create-staff',
    ) &&
    !actor.roleRef.permissions.some(
      (permission) =>
        permission.isActive && permission.key === 'users:change-role',
    )
  )
    throw createError('You are not authorized to create staff accounts.', 403);
  if (isSuperAdmin) {
    return Role.find({
      isActive: true,
      name: { $nin: ['SUPER_ADMIN', 'GUEST'] },
    })
      .select('name displayName isActive')
      .sort({ name: 1 });
  }
  const policy = await StaffCreationPolicy.findOne({
    actorRole: actor.roleRef._id,
    isActive: true,
  }).populate('allowedTargetRoles', 'name displayName isActive');
  if (!policy)
    throw createError(
      'No active staff-creation policy exists for your role.',
      403,
    );
  if (policy.allowAllActiveRoles === true) {
    return Role.find({
      isActive: true,
      name: { $nin: ['SUPER_ADMIN', 'GUEST'] },
    })
      .select('name displayName isActive')
      .sort({ name: 1 });
  }
  const roles = (policy.allowedTargetRoles || []).filter(
    (role) =>
      role.isActive && role.name !== 'SUPER_ADMIN' && role.name !== 'GUEST',
  );
  return roles;
};

export { getUsers, getUserById, createStaff, updateStaff };
