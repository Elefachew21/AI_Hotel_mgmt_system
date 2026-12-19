const migrationVersion = "012_review_analysis_indexes";
const collection = "reviewanalyses";

export const applyReviewAnalysisIndexes = async (db, { dryRun = false } = {}) => {
  const duplicateGroups = await db.collection(collection).aggregate([
    { $group: { _id: "$review", count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 20 },
  ]).toArray().catch((error) => error.codeName === "NamespaceNotFound" ? [] : Promise.reject(error));

  if (duplicateGroups.length) {
    throw Object.assign(new Error("Review analysis index migration stopped because duplicate review analyses exist"), {
      code: "INDEX_MIGRATION_DATA_CONFLICT",
      details: { collection, field: "review", duplicateGroups },
    });
  }

  const indexes = await db.collection(collection).listIndexes().toArray().catch((error) =>
    error.codeName === "NamespaceNotFound" ? [] : Promise.reject(error));
  const plan = {
    create: ["review_1", "status_1_nextAttemptAt_1_attempts_1"],
    existing: indexes.map((index) => index.name),
  };

  if (dryRun) return { version: migrationVersion, dryRun: true, plan };

  await db.collection(collection).createIndex(
    { review: 1 },
    { name: "review_1", unique: true },
  );
  await db.collection(collection).createIndex(
    { status: 1, nextAttemptAt: 1, attempts: 1 },
    { name: "status_1_nextAttemptAt_1_attempts_1" },
  );

  return { version: migrationVersion, dryRun: false, plan };
};

export { migrationVersion };
