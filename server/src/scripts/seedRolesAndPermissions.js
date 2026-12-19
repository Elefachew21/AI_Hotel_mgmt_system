import "dotenv/config";
import mongoose from "mongoose";
import connectDatabase from "../config/database.js";
import Permission from "../models/Permission.js";
import Role from "../models/Role.js";
import permissionCatalog from "../constants/permissionCatalog.js";

const MANAGER_PERMISSIONS = [
  "users:create-staff", "users:read",
  "customers:create", "customers:read", "customers:update",
  "reservations:create", "reservations:read", "reservations:update", "reservations:confirm", "reservations:check-in", "reservations:check-out",
  "group-reservations:create", "group-reservations:read", "group-reservations:update", "group-reservations:cancel",
  "rooms:create", "rooms:read", "rooms:update", "rooms:update-status", "rooms:assign-housekeeper",
  "room-types:create", "room-types:read", "room-types:update", "bed-types:create", "bed-types:read", "bed-types:update",
  "payments:create", "folios:read", "folios:close",
  "roles:create", "roles:read", "roles:update", "roles:manage-permissions",
  "housekeeping:start", "housekeeping:complete", "housekeeping:read-all",
  "kitchen:kots:read", "kitchen:kots:accept", "kitchen:kots:reassign", "kitchen:kots:transition", "kitchen:kots:cancel",
  "restaurant:manage",
  "restaurant:waiters:assign", "restaurant:waiter:serve",
  "content:manage",
  "maintenance:create", "maintenance:read", "maintenance:assign", "maintenance:start", "maintenance:complete", "maintenance:work", "maintenance:cancel", "maintenance:management-decision",
  "inventory:items:create", "inventory:items:read", "inventory:items:update", "inventory:receive", "inventory:issue", "inventory:adjust", "inventory:movements:read", "inventory:low-stock:read", "inventory:suppliers:create", "inventory:suppliers:read", "inventory:suppliers:update",
  "notifications:read", "notifications:mark-read",
  "reports:sentiment:read",
  "settings:read", "settings:update",
  "audit:read",
];

const assignments = {
  SUPER_ADMIN: "ALL",
  MANAGER: MANAGER_PERMISSIONS,
  RECEPTIONIST: ["customers:create", "customers:read", "customers:update", "reservations:create", "reservations:read", "reservations:update", "reservations:confirm", "reservations:check-in", "reservations:check-out", "group-reservations:create", "group-reservations:read", "folios:read", "payments:create", "maintenance:create", "maintenance:read", "notifications:read", "notifications:mark-read"],
  HOUSEKEEPER: ["maintenance:create", "maintenance:read", "housekeeping:start", "housekeeping:complete", "notifications:read", "notifications:mark-read"],
  MAINTENANCE_TECHNICIAN: ["maintenance:read", "maintenance:work", "maintenance:start", "maintenance:complete", "notifications:read", "notifications:mark-read"],
  KITCHEN_STAFF: ["kitchen:kots:read", "kitchen:kots:accept", "kitchen:kots:transition", "kitchen:kots:cancel", "notifications:read", "notifications:mark-read"],
  WAITER: ["restaurant:waiter:serve", "notifications:read", "notifications:mark-read"],
  CASHIER: ["payments:create", "folios:read", "folios:close", "notifications:read", "notifications:mark-read"],
  GUEST: [],
};

try {
  await connectDatabase();
  for (const permission of permissionCatalog) await Permission.updateOne({ key: permission.key }, { $set: { ...permission, isSystemPermission: true }, $setOnInsert: { isActive: true } }, { upsert: true });
  const permissions = await Permission.find({ isActive: true }).select("_id key");
  const ids = new Map(permissions.map((permission) => [permission.key, permission._id]));
  for (const [name, keys] of Object.entries(assignments)) {
    const permissionIds = keys === "ALL" ? permissions.map((permission) => permission._id) : keys.map((key) => ids.get(key));
    const update = {
      $set: { displayName: name, isSystemRole: true, isDeactivationProtected: name === "SUPER_ADMIN" },
      $setOnInsert: { isActive: true },
    };
    if (name === "SUPER_ADMIN") {
      update.$set.permissions = permissionIds;
    } else if (permissionIds.length) {
      // Add only the explicit system-role permissions. Existing custom-role
      // assignments are preserved because no permissions are removed.
      update.$addToSet = { permissions: { $each: permissionIds } };
    } else {
      update.$setOnInsert.permissions = [];
    }
    await Role.updateOne({ name }, update, { upsert: true });
  }
  console.log("Roles and permissions seeded.");
} finally { await mongoose.disconnect(); }
