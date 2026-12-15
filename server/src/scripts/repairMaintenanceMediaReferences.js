import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import MaintenanceRequest from "../models/MaintenanceRequest.js";
import MediaAsset from "../models/MediaAsset.js";
import MediaReference from "../models/MediaReference.js";

export const parseRepairArguments = (argv = []) => {
  let maintenanceId;
  let dryRun = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--dry-run") {
      dryRun = true;
    } else if (argument.startsWith("--maintenance-id=")) {
      maintenanceId = argument.slice("--maintenance-id=".length);
    } else if (argument === "--maintenance-id") {
      maintenanceId = argv[index + 1];
      index += 1;
    }
  }
  return { maintenanceId, dryRun };
};

const fail = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
};

export const repairMaintenanceMediaReferences = async ({ maintenanceId, dryRun = false } = {}) => {
  if (!mongoose.isValidObjectId(maintenanceId)) fail("--maintenance-id must be a valid MaintenanceRequest ID");
  const request = await MaintenanceRequest.findById(maintenanceId).select("photos").lean();
  if (!request) fail("Maintenance request not found");

  const result = [];
  for (const photo of request.photos || []) {
    if (!photo.mediaAsset) continue;
    const asset = await MediaAsset.findOne({ _id: photo.mediaAsset, processingStatus: "STORED" }).select("_id provider contentHash storageKey variants").lean();
    if (!asset) fail(`Stored MediaAsset not found for photo ${photo._id}`);
    const assetKeys = [asset.storageKey, ...(asset.variants || []).map((variant) => variant.storageKey)].filter(Boolean);
    if (!assetKeys.includes(photo.storageKey) || (photo.contentHash && photo.contentHash !== asset.contentHash)) {
      fail(`Maintenance photo ${photo._id} does not match its MediaAsset`);
    }
    const filter = { mediaAsset: asset._id, ownerType: "MaintenanceRequest", ownerId: request._id, purpose: "MAINTENANCE_PHOTO" };
    const existing = await MediaReference.findOne(filter).select("_id").lean();
    if (existing) {
      result.push({ photoId: photo._id, mediaAssetId: asset._id, status: "already-linked" });
      continue;
    }
    if (!dryRun) await MediaReference.findOneAndUpdate(filter, { $setOnInsert: filter }, { upsert: true, new: true });
    result.push({ photoId: photo._id, mediaAssetId: asset._id, provider: asset.provider, status: dryRun ? "would-link" : "linked" });
  }
  return { maintenanceId, dryRun, references: result };
};

const isDirectExecution = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const { maintenanceId, dryRun } = parseRepairArguments(process.argv.slice(2));
  try {
    const { default: connectDatabase } = await import("../config/database.js");
    await connectDatabase();
    console.log(JSON.stringify(await repairMaintenanceMediaReferences({ maintenanceId, dryRun }), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
