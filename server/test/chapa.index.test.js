import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { applyChapaAttemptIndexes, migrationVersion } from "../src/migrations/002_chapa_attempt_indexes.js";

const attemptFields = (suffix, overrides = {}) => ({
  folio: new mongoose.Types.ObjectId(),
  initiatedBy: new mongoose.Types.ObjectId(),
  merchantReference: `IDX${suffix}${new mongoose.Types.ObjectId().toString().slice(-10)}`.slice(0, 20),
  amount: 1,
  amountMinor: 100,
  currency: "ETB",
  environment: "test",
  status: "PENDING",
  idempotencyScope: `scope-${suffix}-${new mongoose.Types.ObjectId()}`,
  idempotencyKeyHash: new mongoose.Types.ObjectId().toString(),
  idempotencyRequestHash: "payload",
  ...overrides,
});

describe("Chapa payment attempt indexes", () => {
  it("allows nullable references and enforces non-null provider uniqueness", async () => {
    const Attempt = mongoose.model("ChapaPaymentAttempt");
    await Attempt.create(attemptFields("NULL1"));
    await Attempt.create(attemptFields("NULL2"));
    await Attempt.create(attemptFields("REF1", { chapaReference: "PROVIDER-UNIQUE-1" }));
    await expect(Attempt.create(attemptFields("REF2", { chapaReference: "PROVIDER-UNIQUE-1" })))
      .rejects.toMatchObject({ code: 11000 });
    await Attempt.create(attemptFields("REF3", { chapaReference: "PROVIDER-UNIQUE-2" }));

    const merchant = attemptFields("MERCHANT", { merchantReference: "MERCHANT-UNIQUE-1" });
    await Attempt.create(merchant);
    await expect(Attempt.create({ ...merchant, _id: undefined, chapaReference: null }))
      .rejects.toMatchObject({ code: 11000 });
    const idempotent = attemptFields("IDEMPOTENT", { idempotencyScope: "same-scope", idempotencyKeyHash: "same-key" });
    await Attempt.create(idempotent);
    await expect(Attempt.create({ ...attemptFields("IDEMPOTENT2"), idempotencyScope: "same-scope", idempotencyKeyHash: "same-key" }))
      .rejects.toMatchObject({ code: 11000 });

    const collection = mongoose.connection.db.collection("chapapaymentattempts");
    await collection.insertOne({ ...attemptFields("MISSING"), chapaReference: undefined });
    expect(await collection.countDocuments({ chapaReference: null })).toBeGreaterThanOrEqual(2);
  });

  it("detects duplicate provider references before replacing the obsolete index", async () => {
    const collection = mongoose.connection.db.collection("chapapaymentattempts");
    const first = attemptFields("DUP1", { chapaReference: "PROVIDER-DUPLICATE" });
    const second = attemptFields("DUP2", { chapaReference: "PROVIDER-DUPLICATE" });
    await collection.dropIndex("chapaReference_1");
    await collection.insertMany([first, second]);

    try {
      await expect(applyChapaAttemptIndexes(mongoose.connection.db, { dryRun: true }))
        .rejects.toMatchObject({ code: "INDEX_MIGRATION_DATA_CONFLICT" });
      expect(await collection.countDocuments({ chapaReference: "PROVIDER-DUPLICATE" })).toBe(2);
    } finally {
      await collection.deleteMany({ _id: { $in: [first._id, second._id] } });
      await applyChapaAttemptIndexes(mongoose.connection.db);
    }
  });

  it("creates the partial index and is safe to rerun", async () => {
    const first = await applyChapaAttemptIndexes(mongoose.connection.db);
    const second = await applyChapaAttemptIndexes(mongoose.connection.db);
    const indexes = await mongoose.connection.db.collection("chapapaymentattempts").listIndexes().toArray();
    const index = indexes.find((item) => item.name === "chapaReference_1");

    expect(first.version).toBe(migrationVersion);
    expect(second.plan.create).toHaveLength(0);
    expect(second.plan.replace).toHaveLength(0);
    expect(index).toMatchObject({ unique: true, partialFilterExpression: { chapaReference: { $type: "string" } } });
  });
});
