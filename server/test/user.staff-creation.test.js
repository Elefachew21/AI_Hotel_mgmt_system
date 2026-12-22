import { beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';

vi.mock('../src/services/email.service.js', () => ({
  sendOtpEmail: vi.fn().mockResolvedValue(undefined),
}));

import Permission from '../src/models/Permission.js';
import Role from '../src/models/Role.js';
import StaffCreationPolicy from '../src/models/StaffCreationPolicy.js';
import User from '../src/models/User.js';
import AuditLog from '../src/models/AuditLog.js';
import {
  createStaff,
  getAssignableStaffRoles,
  updateStaff,
} from '../src/services/user.service.js';

const id = () => new mongoose.Types.ObjectId();
const roleNames = [
  'SUPER_ADMIN',
  'GUEST',
  'MANAGER',
  'CASHIER',
  'STAFF_CREATOR_TEST',
  'RESTRICTED_CREATOR_TEST',
  'INACTIVE_STAFF_ROLE_TEST',
  'ROLE_ASSIGNER_TEST',
  'ROLE_OUTSIDE_POLICY_TEST',
];

const createRole = (name, permissions = []) =>
  Role.create({
    name,
    displayName: name,
    permissions,
    isActive: true,
  });

const createUser = (role) =>
  User.create({
    firstName: 'Staff',
    lastName: 'Creator',
    email: `staff-role-test-${id()}@example.invalid`,
    passwordHash: 'existing-password-hash',
    role: role.name,
    roleRef: role._id,
    status: 'ACTIVE',
    emailVerified: true,
  });

const createStaffAccount = (actorId, roleId, suffix) =>
  createStaff({
    username: `staff-${suffix}`,
    firstName: 'New',
    lastName: 'Staff',
    email: `staff-role-test-${suffix}-${id()}@example.invalid`,
    phone: '+251911000000',
    password: 'StrongPassword1!',
    roleId,
    actorId,
    requestId: 'staff-role-test',
  });

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({ email: /^staff-role-test-/ }),
    Role.deleteMany({ name: { $in: roleNames } }),
    Permission.deleteMany({
      key: { $in: ['users:create-staff', 'users:change-role'] },
    }),
    AuditLog.deleteMany({ action: 'users.staff_updated' }),
  ]);
  await StaffCreationPolicy.deleteMany({});
});

describe('staff role assignment', () => {
  it('lets Super Admin retrieve active assignable roles without a policy', async () => {
    const [superAdmin, guest, manager, cashier, inactive] = await Promise.all([
      createRole('SUPER_ADMIN'),
      createRole('GUEST'),
      createRole('MANAGER'),
      createRole('CASHIER'),
      Role.create({
        name: 'INACTIVE_STAFF_ROLE_TEST',
        displayName: 'Inactive',
        isActive: false,
      }),
    ]);
    const actor = await createUser(superAdmin);

    const roles = await getAssignableStaffRoles(actor._id);

    expect(roles.map((role) => role.name)).toEqual(['CASHIER', 'MANAGER']);
    expect(roles.map((role) => role.name)).not.toContain(guest.name);
    expect(roles.map((role) => role.name)).not.toContain(superAdmin.name);
    expect(roles.map((role) => role.name)).not.toContain(inactive.name);
  });

  it('lets Super Admin create Manager and Cashier accounts without a policy', async () => {
    const [superAdmin, manager, cashier] = await Promise.all([
      createRole('SUPER_ADMIN'),
      createRole('MANAGER'),
      createRole('CASHIER'),
    ]);
    const actor = await createUser(superAdmin);

    const managerResult = await createStaffAccount(
      actor._id,
      manager._id,
      'manager',
    );
    const cashierResult = await createStaffAccount(
      actor._id,
      cashier._id,
      'cashier',
    );

    expect(managerResult.user.role).toBe('MANAGER');
    expect(cashierResult.user.role).toBe('CASHIER');
    expect(managerResult.user.emailVerified).toBe(false);
    expect(cashierResult.user.emailVerified).toBe(false);
    expect(managerResult.verificationEmailSent).toBe(true);
    expect(cashierResult.verificationEmailSent).toBe(true);
  });

  it('uses the non-Super-Admin policy for role-only assignable-role access', async () => {
    const permission = await Permission.create({
      key: 'users:change-role',
      name: 'Change Role Test',
      module: 'Users',
      description: 'Test permission',
      isActive: true,
    });
    const [actorRole, cashier, manager] = await Promise.all([
      createRole('ROLE_ASSIGNER_TEST', [permission._id]),
      createRole('CASHIER'),
      createRole('MANAGER'),
    ]);
    const actor = await createUser(actorRole);

    await StaffCreationPolicy.create({
      actorRole: actorRole._id,
      allowedTargetRoles: [cashier._id],
      allowAllActiveRoles: false,
      isActive: true,
      createdBy: actor._id,
      updatedBy: actor._id,
    });

    const roles = await getAssignableStaffRoles(actor._id);
    expect(roles.map((role) => role.name)).toEqual(['CASHIER']);
    expect(roles.map((role) => role.name)).not.toContain(manager.name);
  });

  it('keeps Super Admin hierarchy protections intact', async () => {
    const [superAdmin, guest] = await Promise.all([
      createRole('SUPER_ADMIN'),
      createRole('GUEST'),
    ]);
    const actor = await createUser(superAdmin);

    await expect(
      createStaffAccount(actor._id, superAdmin._id, 'super-admin'),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      createStaffAccount(actor._id, guest._id, 'guest'),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('requires a policy and enforces allowed target roles for non-Super-Admins', async () => {
    const permission = await Permission.create({
      key: 'users:create-staff',
      name: 'Create Staff Test',
      module: 'Users',
      description: 'Test permission',
      isActive: true,
    });
    const [creatorRole, cashier, manager] = await Promise.all([
      createRole('STAFF_CREATOR_TEST', [permission._id]),
      createRole('CASHIER'),
      createRole('MANAGER'),
    ]);
    const actor = await createUser(creatorRole);

    await expect(
      createStaffAccount(actor._id, cashier._id, 'without-policy'),
    ).rejects.toMatchObject({
      statusCode: 403,
      message: 'No active staff-creation policy exists for your role.',
    });

    await StaffCreationPolicy.create({
      actorRole: creatorRole._id,
      allowedTargetRoles: [cashier._id],
      allowAllActiveRoles: false,
      isActive: true,
      createdBy: actor._id,
      updatedBy: actor._id,
    });

    const allowed = await createStaffAccount(
      actor._id,
      cashier._id,
      'allowed-cashier',
    );
    expect(allowed.user.role).toBe('CASHIER');
    await expect(
      createStaffAccount(actor._id, manager._id, 'disallowed-manager'),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('keeps the non-Super-Admin Manager restriction', async () => {
    const permission = await Permission.create({
      key: 'users:create-staff',
      name: 'Create Staff Test',
      module: 'Users',
      description: 'Test permission',
      isActive: true,
    });
    const [creatorRole, manager] = await Promise.all([
      createRole('RESTRICTED_CREATOR_TEST', [permission._id]),
      createRole('MANAGER'),
    ]);
    const actor = await createUser(creatorRole);
    await StaffCreationPolicy.create({
      actorRole: creatorRole._id,
      allowedTargetRoles: [manager._id],
      allowAllActiveRoles: false,
      isActive: true,
      createdBy: actor._id,
      updatedBy: actor._id,
    });

    await expect(
      createStaffAccount(actor._id, manager._id, 'manager-restricted'),
    ).rejects.toMatchObject({
      statusCode: 403,
      message: 'Only a Super Admin can create a Manager account.',
    });
  });

  it('lets Super Admin change guest and staff roles without a policy and audits the changes', async () => {
    const [superAdmin, guest, cashier, manager] = await Promise.all([
      createRole('SUPER_ADMIN'),
      createRole('GUEST'),
      createRole('CASHIER'),
      createRole('MANAGER'),
    ]);
    const actor = await createUser(superAdmin);
    const guestUser = await createUser(guest);
    const staffUser = await createUser(cashier);

    const promoted = await updateStaff({
      userId: guestUser._id,
      actorId: actor._id,
      updates: { roleId: cashier._id },
      requestId: 'super-role-test-guest',
    });
    const changed = await updateStaff({
      userId: staffUser._id,
      actorId: actor._id,
      updates: { roleId: manager._id },
      requestId: 'super-role-test-staff',
    });

    expect(promoted.role).toBe('CASHIER');
    expect(String(promoted.roleRef)).toBe(String(cashier._id));
    expect(changed.role).toBe('MANAGER');
    expect(String(changed.roleRef)).toBe(String(manager._id));

    const audit = await AuditLog.findOne({
      action: 'users.staff_updated',
      requestId: 'super-role-test-staff',
    });
    expect(audit).toBeTruthy();
    expect(audit.actor.toString()).toBe(actor._id.toString());
    expect(audit.details.changes.role).toEqual({
      from: 'CASHIER',
      to: 'MANAGER',
    });
  });

  it('keeps protected and unavailable role checks for Super Admin updates', async () => {
    const [superAdmin, guest, inactive] = await Promise.all([
      createRole('SUPER_ADMIN'),
      createRole('GUEST'),
      Role.create({
        name: 'INACTIVE_STAFF_ROLE_TEST',
        displayName: 'Inactive',
        isActive: false,
      }),
    ]);
    const actor = await createUser(superAdmin);
    const target = await createUser(guest);

    await expect(
      updateStaff({
        userId: target._id,
        actorId: actor._id,
        updates: { roleId: superAdmin._id },
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      updateStaff({
        userId: target._id,
        actorId: actor._id,
        updates: { roleId: inactive._id },
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      updateStaff({
        userId: target._id,
        actorId: actor._id,
        updates: { roleId: id() },
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('requires an active policy and restricts non-Super-Admin role updates', async () => {
    const permission = await Permission.create({
      key: 'users:change-role',
      name: 'Change Role Test',
      module: 'Users',
      description: 'Test permission',
      isActive: true,
    });
    const [actorRole, cashier, outsideRole] = await Promise.all([
      createRole('ROLE_ASSIGNER_TEST', [permission._id]),
      createRole('CASHIER'),
      createRole('ROLE_OUTSIDE_POLICY_TEST'),
    ]);
    const actor = await createUser(actorRole);
    const target = await createUser(cashier);

    await expect(
      updateStaff({
        userId: target._id,
        actorId: actor._id,
        updates: { roleId: cashier._id },
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
      message: 'Your role has no active staff-role assignment policy.',
    });

    await StaffCreationPolicy.create({
      actorRole: actorRole._id,
      allowedTargetRoles: [cashier._id],
      allowAllActiveRoles: false,
      isActive: true,
      createdBy: actor._id,
      updatedBy: actor._id,
    });

    const updated = await updateStaff({
      userId: target._id,
      actorId: actor._id,
      updates: { roleId: cashier._id },
    });
    expect(updated.role).toBe('CASHIER');

    await expect(
      updateStaff({
        userId: target._id,
        actorId: actor._id,
        updates: { roleId: outsideRole._id },
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
      message: 'Your staff-role assignment policy does not allow this role.',
    });
  });

  it('denies role updates without permission and preserves the manager hierarchy restriction', async () => {
    const [unauthorizedRole, manager, guest] = await Promise.all([
      createRole('ROLE_ASSIGNER_TEST'),
      createRole('MANAGER'),
      createRole('GUEST'),
    ]);
    const actor = await createUser(unauthorizedRole);
    const target = await createUser(guest);

    await expect(
      updateStaff({
        userId: target._id,
        actorId: actor._id,
        updates: { roleId: manager._id },
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
      message: 'You do not have permission to change staff roles.',
    });
  });
});
