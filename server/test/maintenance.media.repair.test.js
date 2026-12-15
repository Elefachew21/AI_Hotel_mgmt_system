import mongoose from "mongoose";
import { afterEach, describe, expect, it } from "vitest";
import MaintenanceRequest from "../src/models/MaintenanceRequest.js";
import MediaAsset from "../src/models/MediaAsset.js";
import MediaReference from "../src/models/MediaReference.js";
import { parseRepairArguments, repairMaintenanceMediaReferences } from "../src/scripts/repairMaintenanceMediaReferences.js";

const maintenanceId = "6afdab5c3f7240cf25f053dc";

afterEach(async () => {
  await MediaReference.deleteMany({ ownerType: "MaintenanceRequest" });
  await MediaAsset.deleteMany({ contentHash: "d".repeat(64) });
  await MaintenanceRequest.deleteMany({ requestNumber: "MR-REPAIR-TEST" });
});

describe("maintenance media repair arguments and dry-run", () => {
  it("accepts equals and separated maintenance-id argument forms", () => {
    expect(parseRepairArguments([`--maintenance-id=${maintenanceId}`, "--dry-run"]))
      .toEqual({ maintenanceId, dryRun: true });
    expect(parseRepairArguments(["--maintenance-id", maintenanceId, "--dry-run"]))
      .toEqual({ maintenanceId, dryRun: true });
    expect(mongoose.isValidObjectId(maintenanceId)).toBe(true);
  });

  it("does not write a MediaReference during dry-run", async () => {
    const asset = await MediaAsset.create({
      mediaType: "IMAGE",
      mimeType: "image/jpeg",
      fileSize: 1,
      contentHash: "d".repeat(64),
      provider: "LOCAL",
      storageKey: `${"d".repeat(64)}.jpg`,
      processingStatus: "STORED",
      createdBy: new mongoose.Types.ObjectId(),
    });
    const request = await MaintenanceRequest.create({
      requestNumber: "MR-REPAIR-TEST",
      locationType: "KITCHEN",
      locationName: "Test Kitchen",
      reportedBy: new mongoose.Types.ObjectId(),
      category: "OTHER",
      severity: "MINOR",
      photos: [{ mediaAsset: asset._id, storageKey: asset.storageKey, contentHash: asset.contentHash }],
    });

    const result = await repairMaintenanceMediaReferences({ maintenanceId: request._id, dryRun: true });
    expect(result.references[0].status).toBe("would-link");
    expect(await MediaReference.countDocuments({ ownerId: request._id })).toBe(0);
  });
});
