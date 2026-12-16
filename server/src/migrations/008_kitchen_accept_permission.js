const migrationVersion = "008_kitchen_accept_permission";

const permission = {
  key: "kitchen:kots:accept",
  name: "Accept Kitchen Orders",
  module: "Kitchen",
  description: "Accept Kitchen Orders",
  isSystemPermission: true,
  isActive: true,
};

export const applyKitchenAcceptPermission = async (db, { dryRun = false } = {}) => {
  const permissions = db.collection("permissions");
  const roles = db.collection("roles");
  const existing = await permissions.findOne({ key: permission.key });
  const roleDocs = await roles.find({ name: { $in: ["KITCHEN_STAFF", "MANAGER"] } }, { projection: { _id: 1, name: 1, permissions: 1 } }).toArray();
  const missingRoles = roleDocs.filter((role) => !existing || !(role.permissions || []).some((id) => String(id) === String(existing._id))).map((role) => role.name);
  const plan = { permission: existing ? "already-registered" : "register", roles: missingRoles };
  if (dryRun) return { version: migrationVersion, dryRun: true, plan };

  const permissionResult = await permissions.updateOne(
    { key: permission.key },
    { $set: permission, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
  const savedPermission = await permissions.findOne({ key: permission.key }, { projection: { _id: 1 } });
  for (const roleName of missingRoles) {
    await roles.updateOne({ name: roleName }, { $addToSet: { permissions: savedPermission._id }, $set: { updatedAt: new Date() } });
  }
  return { version: migrationVersion, dryRun: false, plan: { ...plan, permissionResult: permissionResult.acknowledged } };
};

export { migrationVersion };
