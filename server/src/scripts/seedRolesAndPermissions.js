import "dotenv/config";
import mongoose from "mongoose";
import connectDatabase from "../config/database.js";
import Permission from "../models/Permission.js";
import Role from "../models/Role.js";
import permissionCatalog from "../constants/permissionCatalog.js";

const assignments = {
  SUPER_ADMIN: "ALL",
  MANAGER: permissionCatalog.map((permission) => permission.key),
  RECEPTIONIST: ["customers:create", "customers:read", "customers:update", "reservations:create", "reservations:confirm", "reservations:check-in", "reservations:check-out"],
  GUEST: [],
};

try {
  await connectDatabase();
  for (const permission of permissionCatalog) await Permission.updateOne({ key: permission.key }, { $set: { ...permission, isSystemPermission: true }, $setOnInsert: { isActive: true } }, { upsert: true });
  const permissions = await Permission.find({ isActive: true }).select("_id key");
  const ids = new Map(permissions.map((permission) => [permission.key, permission._id]));
  for (const [name, keys] of Object.entries(assignments)) {
    const permissionIds = keys === "ALL" ? permissions.map((permission) => permission._id) : keys.map((key) => ids.get(key));
    const update = { $set: { displayName: name, isSystemRole: true, isDeactivationProtected: name === "SUPER_ADMIN" }, $setOnInsert: { isActive: true, permissions: permissionIds } };
    if (name === "SUPER_ADMIN") {
      update.$set.permissions = permissionIds;
      delete update.$setOnInsert.permissions;
    }
    await Role.updateOne({ name }, update, { upsert: true });
  }
  console.log("Roles and permissions seeded.");
} finally { await mongoose.disconnect(); }
