import "dotenv/config";
import mongoose from "mongoose";
import connectDatabase from "../config/database.js";
import { applyMasterFolioIndexes, migrationVersion as masterFolioMigrationVersion } from "../migrations/001_master_folio_indexes.js";
import { applyChapaAttemptIndexes, migrationVersion as chapaAttemptMigrationVersion } from "../migrations/002_chapa_attempt_indexes.js";
import { applyReviewIndexes, migrationVersion as reviewMigrationVersion } from "../migrations/004_review_indexes.js";

const dryRun = process.argv.includes("--dry-run");
const migrationCollection = "schema_migrations";
const migrations = [
  { version: masterFolioMigrationVersion, apply: applyMasterFolioIndexes },
  { version: chapaAttemptMigrationVersion, apply: applyChapaAttemptIndexes },
  { version: reviewMigrationVersion, apply: applyReviewIndexes },
];

try {
  await connectDatabase();
  const appliedMigrations = mongoose.connection.db.collection(migrationCollection);
  const results = [];

  for (const migration of migrations) {
    const alreadyApplied = await appliedMigrations.findOne({ _id: migration.version });
    if (alreadyApplied && !dryRun) {
      results.push({ version: migration.version, status: "already-applied" });
      continue;
    }

    const result = await migration.apply(mongoose.connection.db, { dryRun });
    if (!dryRun) {
      await appliedMigrations.updateOne(
        { _id: migration.version },
        { $set: { version: migration.version, appliedAt: new Date() } },
        { upsert: true },
      );
    }
    results.push({ ...result, status: dryRun ? "dry-run" : "applied" });
  }
  console.log(JSON.stringify(results, null, 2));
} catch (error) {
  console.error(error.code || "INDEX_MIGRATION_FAILED", error.message);
  if (error.details) console.error(JSON.stringify(error.details, null, 2));
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
