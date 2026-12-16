const migrationVersion = "009_kitchen_estimate_monitoring_index";
const definition = { name: "status_1_estimatedCompletionAt_1", key: { status: 1, estimatedCompletionAt: 1 } };

export const applyKitchenEstimateMonitoringIndex = async (db, { dryRun = false } = {}) => {
  const collection = "kitchenordertickets";
  const indexes = await db.collection(collection).listIndexes().toArray().catch((error) => error.codeName === "NamespaceNotFound" ? [] : Promise.reject(error));
  const current = indexes.find((index) => index.name === definition.name);
  const sameKey = indexes.find((index) => JSON.stringify(index.key || {}) === JSON.stringify(definition.key));
  const plan = current ? { drop: [], create: false } : { drop: sameKey ? [sameKey.name] : [], create: true };
  if (dryRun) return { version: migrationVersion, dryRun: true, plan };
  for (const name of plan.drop) await db.collection(collection).dropIndex(name);
  if (plan.create) await db.collection(collection).createIndex(definition.key, { name: definition.name });
  return { version: migrationVersion, dryRun: false, plan };
};

export { migrationVersion };
