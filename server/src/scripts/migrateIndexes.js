import "dotenv/config";
import mongoose from "mongoose";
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

const dryRun = process.argv.includes("--dry-run");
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
