const migrationVersion = "002_chapa_attempt_indexes";
const collection = "chapapaymentattempts";
const definition = {
  name: "chapaReference_1",
  key: { chapaReference: 1 },
  unique: true,
  partialFilterExpression: { chapaReference: { $type: "string" } },
};

const sameJson = (left, right) => JSON.stringify(left || {}) === JSON.stringify(right || {});

const equivalent = (index) => (
  sameJson(index.key, definition.key)
  && index.unique === definition.unique
  && sameJson(index.partialFilterExpression, definition.partialFilterExpression)
);

const listIndexes = async (db) => {
  try {
    return await db.collection(collection).listIndexes().toArray();
  } catch (error) {
    if (error.codeName === "NamespaceNotFound") return [];
    throw error;
  }
};

const validateData = async (db) => {
  const duplicates = await db.collection(collection).aggregate([
    { $match: { chapaReference: { $type: "string" } } },
    { $group: { _id: "$chapaReference", count: { $sum: 1 }, ids: { $push: "$_id" } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 20 },
  ]).toArray();

  if (duplicates.length) {
    const error = new Error("Index migration stopped because duplicate non-null Chapa references exist");
    error.code = "INDEX_MIGRATION_DATA_CONFLICT";
    error.details = { collection, field: "chapaReference", duplicates };
    throw error;
  }
};

const inspectIndexes = async (db) => {
  const indexes = await listIndexes(db);
  const current = indexes.find((index) => index.name === definition.name);
  if (current && equivalent(current)) return { create: [], retain: [definition.name], replace: [], drop: [] };

  const equivalentIndex = indexes.find(equivalent);
  if (equivalentIndex) {
    return { create: [], retain: [equivalentIndex.name], replace: [], drop: [] };
  }

  const sameKey = indexes.find((index) => sameJson(index.key, definition.key));
  if (sameKey) return { create: [], retain: [], replace: [{ from: sameKey.name, to: definition.name }], drop: [] };
  return { create: [definition.name], retain: [], replace: [], drop: [] };
};

export const inspectChapaAttemptIndexes = async (db) => {
  await validateData(db);
  return inspectIndexes(db);
};

export const applyChapaAttemptIndexes = async (db, { dryRun = false } = {}) => {
  const plan = await inspectChapaAttemptIndexes(db);
  if (dryRun) return { version: migrationVersion, dryRun: true, plan };

  for (const replacement of plan.replace) {
    await db.collection(collection).dropIndex(replacement.from);
    await db.collection(collection).createIndex(definition.key, {
      name: definition.name,
      unique: definition.unique,
      partialFilterExpression: definition.partialFilterExpression,
    });
  }

  for (const name of plan.create) {
    if (name !== definition.name) continue;
    await db.collection(collection).createIndex(definition.key, {
      name: definition.name,
      unique: definition.unique,
      partialFilterExpression: definition.partialFilterExpression,
    });
  }

  return { version: migrationVersion, dryRun: false, plan };
};

export { migrationVersion };
