const migrationVersion = "010_waiter_dashboard_permission";

const permission = {
  key: "restaurant:waiter:serve",
  name: "Serve Restaurant Orders",
  module: "Restaurant",
  description: "Serve Restaurant Orders",
  isSystemPermission: true,
  isActive: true,
};

export const applyWaiterDashboardPermission = async (db, { dryRun = false } = {}) => {
  const permissions = db.collection("permissions");
  const roles = db.collection("roles");
  const existing = await permissions.findOne({ key: permission.key }, { projection: { _id: 1 } });
  const waiter = await roles.findOne({ name: "WAITER" }, { projection: { _id: 1, permissions: 1 } });
  const alreadyAssigned = Boolean(existing && waiter?.permissions?.some((id) => String(id) === String(existing._id)));
  const plan = { permission: existing ? "already-registered" : "register", role: waiter && !alreadyAssigned ? "WAITER" : null };
  if (dryRun) return { version: migrationVersion, dryRun: true, plan };

  await permissions.updateOne(
    { key: permission.key },
    { $set: permission, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
  const savedPermission = await permissions.findOne({ key: permission.key }, { projection: { _id: 1 } });
  if (waiter && !alreadyAssigned) {
    await roles.updateOne({ _id: waiter._id }, { $addToSet: { permissions: savedPermission._id }, $set: { updatedAt: new Date() } });
  }
  return { version: migrationVersion, dryRun: false, plan };
};

export { migrationVersion };
