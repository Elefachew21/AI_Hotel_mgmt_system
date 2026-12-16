const migrationVersion = "005_media_asset_storage_key_index";
const collection = "mediaassets";
const definition = {
  name: "provider_1_storageKey_1",
  key: { provider: 1, storageKey: 1 },
  unique: true,
  partialFilterExpression: { storageKey: { $type: "string" } },
};

const sameJson = (left, right) => JSON.stringify(left || {}) === JSON.stringify(right || {});

export const applyMediaAssetStorageKeyIndex = async (db, { dryRun = false } = {}) => {
  const indexes = await db.collection(collection).listIndexes().toArray().catch((error) => error.codeName === "NamespaceNotFound" ? [] : Promise.reject(error));
  const current = indexes.find((index) => index.name === definition.name);
  const equivalent = current && current.unique === definition.unique && sameJson(current.key, definition.key) && sameJson(current.partialFilterExpression, definition.partialFilterExpression);
  const sameKey = indexes.find((index) => sameJson(index.key, definition.key));
  const plan = equivalent
    ? { drop: [], create: false }
    : { drop: sameKey ? [sameKey.name] : [], create: true };
  if (dryRun) return { version: migrationVersion, dryRun: true, plan };
  for (const name of plan.drop) await db.collection(collection).dropIndex(name);
  if (plan.create) await db.collection(collection).createIndex(definition.key, { name: definition.name, unique: definition.unique, partialFilterExpression: definition.partialFilterExpression });
  return { version: migrationVersion, dryRun: false, plan };
};

export { migrationVersion };
