const migrationVersion = "006_kitchen_monitoring_indexes";
const collection = "kitchenordertickets";
const definitions = [
  { name: "status_1_assignedChef_1_acknowledgmentDueAt_1", key: { status: 1, assignedChef: 1, acknowledgmentDueAt: 1 } },
  { name: "status_1_preparationDueAt_1", key: { status: 1, preparationDueAt: 1 } },
];

const sameJson = (left, right) => JSON.stringify(left || {}) === JSON.stringify(right || {});

export const applyKitchenMonitoringIndexes = async (db, { dryRun = false } = {}) => {
  const indexes = await db.collection(collection).listIndexes().toArray().catch((error) => error.codeName === "NamespaceNotFound" ? [] : Promise.reject(error));
  const plan = { drop: [], create: [] };
  for (const definition of definitions) {
    const current = indexes.find((index) => index.name === definition.name);
    const sameKey = indexes.find((index) => sameJson(index.key, definition.key));
    if (current && sameJson(current.key, definition.key)) continue;
    if (sameKey) plan.drop.push(sameKey.name);
    plan.create.push(definition.name);
  }
  if (dryRun) return { version: migrationVersion, dryRun: true, plan };
  for (const name of plan.drop) await db.collection(collection).dropIndex(name);
  for (const definition of definitions.filter((item) => plan.create.includes(item.name))) await db.collection(collection).createIndex(definition.key, { name: definition.name });
  return { version: migrationVersion, dryRun: false, plan };
};

export { migrationVersion };
