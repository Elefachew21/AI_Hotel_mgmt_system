const migrationVersion = "007_kitchen_collection_monitoring_index";
const collection = "kitchenordertickets";
const definition = { name: "status_1_collectionDueAt_1", key: { status: 1, collectionDueAt: 1 } };

export const applyKitchenCollectionMonitoringIndex = async (db, { dryRun = false } = {}) => {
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
