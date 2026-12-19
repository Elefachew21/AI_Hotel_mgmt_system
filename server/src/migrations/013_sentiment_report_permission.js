const migrationVersion = "013_sentiment_report_permission";

const permission = {
  key: "reports:sentiment:read",
  name: "View Sentiment Reports",
  module: "Reports",
  description: "View aggregated guest sentiment reports",
  isSystemPermission: true,
  isActive: true,
};

export const applySentimentReportPermission = async (db, { dryRun = false } = {}) => {
  const permissions = db.collection("permissions");
  const roles = db.collection("roles");
  const manager = await roles.findOne(
    { name: "MANAGER", isSystemRole: true },
    { projection: { _id: 1, permissions: 1 } },
  );
  const existing = await permissions.findOne({ key: permission.key }, { projection: { _id: 1 } });
  const alreadyAssigned = Boolean(existing && manager?.permissions?.some((id) => String(id) === String(existing._id)));
  const plan = {
    permission: existing ? "already-registered" : "register",
    role: manager && !alreadyAssigned ? "MANAGER" : null,
  };

  if (dryRun) return { version: migrationVersion, dryRun: true, plan };

  await permissions.updateOne(
    { key: permission.key },
    { $set: permission, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
  const savedPermission = await permissions.findOne({ key: permission.key }, { projection: { _id: 1 } });
  if (manager && !alreadyAssigned) {
    await roles.updateOne(
      { _id: manager._id },
      { $addToSet: { permissions: savedPermission._id }, $set: { updatedAt: new Date() } },
    );
  }

  return { version: migrationVersion, dryRun: false, plan };
};

export { migrationVersion };
