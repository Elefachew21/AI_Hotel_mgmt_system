const migrationVersion = "004_review_indexes";
const collection = "reviews";
const definitions = [
  { name: "hotelReservation_1", key: { targetType: 1, reservation: 1 }, unique: true, partialFilterExpression: { targetType: "HOTEL", reservation: { $type: "objectId" } } },
  { name: "restaurantOrder_1", key: { targetType: 1, restaurantOrder: 1 }, unique: true, partialFilterExpression: { targetType: "RESTAURANT", restaurantOrder: { $type: "objectId" } } },
];
export const applyReviewIndexes = async (db, { dryRun = false } = {}) => {
  const indexes = await db.collection(collection).listIndexes().toArray().catch((error) => error.codeName === "NamespaceNotFound" ? [] : Promise.reject(error));
  const duplicateGroups = await db.collection(collection).aggregate([{ $match: { reservation: { $type: "objectId" }, $or: [{ targetType: "HOTEL" }, { targetType: { $exists: false } }] } }, { $group: { _id: "$reservation", count: { $sum: 1 } } }, { $match: { count: { $gt: 1 } } }, { $limit: 20 }]).toArray();
  if (duplicateGroups.length) throw Object.assign(new Error("Review index migration stopped because duplicate hotel reservation reviews exist"), { code: "INDEX_MIGRATION_DATA_CONFLICT", details: { collection, field: "reservation", duplicateGroups } });
  const plan = { drop: indexes.filter((index) => index.name === "reservation_1").map((index) => index.name), create: definitions.map((definition) => definition.name) };
  if (dryRun) return { version: migrationVersion, dryRun: true, plan };
  for (const name of plan.drop) await db.collection(collection).dropIndex(name);
  for (const definition of definitions) await db.collection(collection).createIndex(definition.key, { name: definition.name, unique: definition.unique, partialFilterExpression: definition.partialFilterExpression });
  return { version: migrationVersion, dryRun: false, plan };
};
export { migrationVersion };
