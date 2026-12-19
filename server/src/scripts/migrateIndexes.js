import "dotenv/config";
import mongoose from "mongoose";
import path from "node:path";
import { fileURLToPath } from "node:url";
import connectDatabase from "../config/database.js";
import { applyMasterFolioIndexes, migrationVersion as masterFolioMigrationVersion } from "../migrations/001_master_folio_indexes.js";
import { applyChapaAttemptIndexes, migrationVersion as chapaAttemptMigrationVersion } from "../migrations/002_chapa_attempt_indexes.js";
import { applyReviewIndexes, migrationVersion as reviewMigrationVersion } from "../migrations/004_review_indexes.js";
import { applyMediaAssetStorageKeyIndex, migrationVersion as mediaAssetStorageKeyMigrationVersion } from "../migrations/005_media_asset_storage_key_index.js";
import { applyKitchenMonitoringIndexes, migrationVersion as kitchenMonitoringMigrationVersion } from "../migrations/006_kitchen_monitoring_indexes.js";
import { applyKitchenCollectionMonitoringIndex, migrationVersion as kitchenCollectionMigrationVersion } from "../migrations/007_kitchen_collection_monitoring_index.js";
import { applyKitchenAcceptPermission, migrationVersion as kitchenAcceptPermissionMigrationVersion } from "../migrations/008_kitchen_accept_permission.js";
import { applyKitchenEstimateMonitoringIndex, migrationVersion as kitchenEstimateMigrationVersion } from "../migrations/009_kitchen_estimate_monitoring_index.js";
import { applyWaiterDashboardPermission, migrationVersion as waiterDashboardPermissionMigrationVersion } from "../migrations/010_waiter_dashboard_permission.js";
import { applyManagerWaiterAssignmentPermission, migrationVersion as managerWaiterAssignmentPermissionMigrationVersion } from "../migrations/011_manager_waiter_assignment_permission.js";
import { applyReviewAnalysisIndexes, migrationVersion as reviewAnalysisMigrationVersion } from "../migrations/012_review_analysis_indexes.js";
import { applySentimentReportPermission, migrationVersion as sentimentReportPermissionMigrationVersion } from "../migrations/013_sentiment_report_permission.js";

const migrationCollection = "schema_migrations";
const migrations = [
  { version: masterFolioMigrationVersion, apply: applyMasterFolioIndexes },
  { version: chapaAttemptMigrationVersion, apply: applyChapaAttemptIndexes },
  { version: reviewMigrationVersion, apply: applyReviewIndexes },
  { version: mediaAssetStorageKeyMigrationVersion, apply: applyMediaAssetStorageKeyIndex },
  { version: kitchenMonitoringMigrationVersion, apply: applyKitchenMonitoringIndexes },
  { version: kitchenCollectionMigrationVersion, apply: applyKitchenCollectionMonitoringIndex },
  { version: kitchenAcceptPermissionMigrationVersion, apply: applyKitchenAcceptPermission },
  { version: kitchenEstimateMigrationVersion, apply: applyKitchenEstimateMonitoringIndex },
  { version: waiterDashboardPermissionMigrationVersion, apply: applyWaiterDashboardPermission },
  { version: managerWaiterAssignmentPermissionMigrationVersion, apply: applyManagerWaiterAssignmentPermission },
  { version: reviewAnalysisMigrationVersion, apply: applyReviewAnalysisIndexes },
  { version: sentimentReportPermissionMigrationVersion, apply: applySentimentReportPermission },
];

export const selectMigrations = (registeredMigrations, only = null) => {
  if (!only) return registeredMigrations;
  const selected = registeredMigrations.filter((migration) => migration.version === only);
  if (!selected.length) {
    throw Object.assign(new Error(`Unknown migration: ${only}`), { code: "UNKNOWN_MIGRATION" });
  }
  return selected;
};

export const parseOnlyMigration = (argv = []) => {
  const values = argv.filter((argument) => argument.startsWith("--only="));
  if (values.length > 1) {
    throw Object.assign(new Error("Only one --only migration selector may be supplied"), { code: "INVALID_MIGRATION_SELECTOR" });
  }
  if (!values.length) return null;
  const value = values[0].slice("--only=".length).trim();
  if (!value) {
    throw Object.assign(new Error("The --only migration selector cannot be empty"), { code: "INVALID_MIGRATION_SELECTOR" });
  }
  return value;
};

export const executeMigrations = async ({ db, selectedMigrations, dryRun = false }) => {
  const appliedMigrations = db.collection(migrationCollection);
  const results = [];

  for (const migration of selectedMigrations) {
    const alreadyApplied = await appliedMigrations.findOne({ _id: migration.version });
    if (alreadyApplied && !dryRun) {
      results.push({ version: migration.version, status: "already-applied" });
      continue;
    }

    const result = await migration.apply(db, { dryRun });
    if (!dryRun) {
      await appliedMigrations.updateOne(
        { _id: migration.version },
        { $set: { version: migration.version, appliedAt: new Date() } },
        { upsert: true },
      );
    }
    results.push({ ...result, status: dryRun ? "dry-run" : "applied" });
  }
  return results;
};

export const runMigrations = async ({ argv = process.argv, connect = connectDatabase } = {}) => {
  const dryRun = argv.includes("--dry-run");
  const only = parseOnlyMigration(argv);
  const selectedMigrations = selectMigrations(migrations, only);
  await connect();
  try {
    const results = await executeMigrations({ db: mongoose.connection.db, selectedMigrations, dryRun });
    console.log(JSON.stringify(results, null, 2));
    return results;
  } finally {
    await mongoose.disconnect();
  }
};

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    await runMigrations();
  } catch (error) {
    console.error(error.code || "INDEX_MIGRATION_FAILED", error.message);
    if (error.details) console.error(JSON.stringify(error.details, null, 2));
    process.exitCode = 1;
  }
}
