import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { applyMasterFolioIndexes, migrationVersion } from "../src/migrations/001_master_folio_indexes.js";

describe("master folio index migration", () => {
  it("supports dry-run and repeatable application", async () => {
    const db = mongoose.connection.db;
    const dryRun = await applyMasterFolioIndexes(db, { dryRun: true });
    expect(dryRun.dryRun).toBe(true);
    expect(dryRun.version).toBe(migrationVersion);

    const applied = await applyMasterFolioIndexes(db);
    const repeated = await applyMasterFolioIndexes(db);
    expect(applied.dryRun).toBe(false);
    expect(repeated.plan.create).toHaveLength(0);
    expect(repeated.plan.replace).toHaveLength(0);
  });

  it("stops without deleting conflicting business records", async () => {
    const folios = mongoose.connection.db.collection("folios");
    const owner = new mongoose.Types.ObjectId();
    const first = new mongoose.Types.ObjectId();
    const second = new mongoose.Types.ObjectId();
    await folios.dropIndex("reservation_1");
    await folios.insertMany([
      { _id: first, reservation: owner, customer: new mongoose.Types.ObjectId(), status: "OPEN" },
      { _id: second, reservation: owner, customer: new mongoose.Types.ObjectId(), status: "OPEN" },
    ]);

    try {
      await expect(applyMasterFolioIndexes(mongoose.connection.db, { dryRun: true }))
        .rejects.toMatchObject({ code: "INDEX_MIGRATION_DATA_CONFLICT" });
      expect(await folios.countDocuments({ _id: { $in: [first, second] } })).toBe(2);
    } finally {
      await folios.deleteMany({ _id: { $in: [first, second] } });
      await applyMasterFolioIndexes(mongoose.connection.db);
    }
  });
});
