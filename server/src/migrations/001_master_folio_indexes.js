const migrationVersion = "001_master_folio_indexes";

const definitions = [
  {
    collection: "folios",
    name: "reservation_1",
    key: { reservation: 1 },
    unique: true,
    partialFilterExpression: { reservation: { $type: "objectId" } },
  },
  {
    collection: "folios",
    name: "groupReservation_1",
    key: { groupReservation: 1 },
    unique: true,
    partialFilterExpression: { groupReservation: { $type: "objectId" } },
  },
  {
    collection: "groupreservations",
    name: "masterFolio_1",
    key: { masterFolio: 1 },
    unique: true,
    partialFilterExpression: { masterFolio: { $type: "objectId" } },
  },
  {
    collection: "folioitems",
    name: "folio_1_sourceType_1_sourceId_1_originReservation_1",
    key: { folio: 1, sourceType: 1, sourceId: 1, originReservation: 1 },
    unique: true,
    partialFilterExpression: { sourceId: { $type: "objectId" } },
  },
];

const obsoleteIndexes = [
  {
    collection: "folioitems",
    name: "folio_1_sourceType_1_sourceId_1",
  },
];

const sameJson = (left, right) => JSON.stringify(left || {}) === JSON.stringify(right || {});

const equivalent = (index, definition) => (
  sameJson(index.key, definition.key)
  && index.unique === definition.unique
  && sameJson(index.partialFilterExpression, definition.partialFilterExpression)
);

const listIndexes = async (db, collection) => {
  try {
    return await db.collection(collection).listIndexes().toArray();
  } catch (error) {
    if (error.codeName === "NamespaceNotFound") return [];
    throw error;
  }
};

const duplicateGroups = async (db, collection, idFields, matchField = idFields[0]) => db.collection(collection).aggregate([
  { $match: { [matchField]: { $type: "objectId" } } },
  { $group: { _id: idFields.reduce((value, field) => ({ ...value, [field]: `$${field}` }), {}), count: { $sum: 1 } } },
  { $match: { count: { $gt: 1 } } },
  { $limit: 20 },
]).toArray();

const validateData = async (db) => {
  const invalidOwners = await db.collection("folios").aggregate([
    {
      $match: {
        $expr: {
          $ne: [
            {
              $add: [
                { $cond: [{ $eq: [{ $type: "$reservation" }, "objectId"] }, 1, 0] },
                { $cond: [{ $eq: [{ $type: "$groupReservation" }, "objectId"] }, 1, 0] },
              ],
            },
            1,
          ],
        },
      },
    },
    { $project: { _id: 1, reservation: 1, groupReservation: 1 } },
    { $limit: 20 },
  ]).toArray();

  const duplicates = {
    folioReservations: await duplicateGroups(db, "folios", ["reservation"]),
    folioGroups: await duplicateGroups(db, "folios", ["groupReservation"]),
    groupMasterFolios: await duplicateGroups(db, "groupreservations", ["masterFolio"]),
    folioItemSources: await duplicateGroups(db, "folioitems", ["folio", "sourceType", "sourceId", "originReservation"], "sourceId"),
  };

  if (invalidOwners.length || Object.values(duplicates).some((items) => items.length)) {
    const error = new Error("Index migration stopped because existing data violates the intended uniqueness rules");
    error.code = "INDEX_MIGRATION_DATA_CONFLICT";
    error.details = { invalidOwners, duplicates };
    throw error;
  }
};

const inspectIndexes = async (db) => {
  const plan = { create: [], retain: [], replace: [], drop: [], conflicts: [] };

  for (const definition of definitions) {
    const indexes = await listIndexes(db, definition.collection);
    const byName = indexes.find((index) => index.name === definition.name);
    const byEquivalent = indexes.find((index) => equivalent(index, definition));

    if (byName && equivalent(byName, definition)) {
      plan.retain.push({ collection: definition.collection, name: definition.name });
      continue;
    }
    if (byEquivalent) {
      plan.retain.push({ collection: definition.collection, name: byEquivalent.name, as: definition.name });
      continue;
    }
    const sameKey = indexes.find((index) => sameJson(index.key, definition.key));
    if (sameKey) {
      plan.replace.push({ collection: definition.collection, from: sameKey.name, to: definition.name });
    } else {
      plan.create.push({ collection: definition.collection, name: definition.name });
    }
  }

  for (const obsolete of obsoleteIndexes) {
    const indexes = await listIndexes(db, obsolete.collection);
    if (indexes.some((index) => index.name === obsolete.name)) plan.drop.push(obsolete);
  }

  return plan;
};

export const inspectMasterFolioIndexes = async (db) => {
  await validateData(db);
  return inspectIndexes(db);
};

export const applyMasterFolioIndexes = async (db, { dryRun = false } = {}) => {
  const plan = await inspectMasterFolioIndexes(db);
  if (dryRun) return { version: migrationVersion, dryRun: true, plan };

  for (const replacement of plan.replace) {
    await db.collection(replacement.collection).dropIndex(replacement.from);
    const definition = definitions.find((item) => item.collection === replacement.collection && item.name === replacement.to);
    await db.collection(definition.collection).createIndex(definition.key, {
      name: definition.name,
      unique: definition.unique,
      partialFilterExpression: definition.partialFilterExpression,
    });
  }
  for (const creation of plan.create) {
    const definition = definitions.find((item) => item.collection === creation.collection && item.name === creation.name);
    await db.collection(definition.collection).createIndex(definition.key, {
      name: definition.name,
      unique: definition.unique,
      partialFilterExpression: definition.partialFilterExpression,
    });
  }
  for (const obsolete of plan.drop) {
    if (!plan.replace.some((item) => item.collection === obsolete.collection && item.from === obsolete.name)) {
      await db.collection(obsolete.collection).dropIndex(obsolete.name);
    }
  }

  return { version: migrationVersion, dryRun: false, plan };
};

export { migrationVersion };
