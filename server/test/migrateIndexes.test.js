import { describe, expect, it, vi } from "vitest";
import { executeMigrations, parseOnlyMigration, selectMigrations } from "../src/scripts/migrateIndexes.js";

const migration = (version, apply = vi.fn().mockResolvedValue({ version })) => ({ version, apply });

const fakeDatabase = () => {
  const applied = {
    findOne: vi.fn().mockResolvedValue(null),
    updateOne: vi.fn().mockResolvedValue({}),
  };
  return { db: { collection: vi.fn().mockReturnValue(applied) }, applied };
};

describe("migration runner selection", () => {
  it("selects exactly the requested registered migration", async () => {
    const first = migration("011_previous");
    const selected = migration("012_review_analysis_indexes");
    const database = fakeDatabase();

    const selectedMigrations = selectMigrations([first, selected], "012_review_analysis_indexes");
    const results = await executeMigrations({ db: database.db, selectedMigrations });

    expect(selectedMigrations).toEqual([selected]);
    expect(first.apply).not.toHaveBeenCalled();
    expect(selected.apply).toHaveBeenCalledTimes(1);
    expect(results).toHaveLength(1);
  });

  it("rejects an unknown migration before execution", () => {
    const apply = vi.fn();
    expect(() => selectMigrations([migration("012_review_analysis_indexes", apply)], "999_unknown")).toThrow("Unknown migration");
    expect(apply).not.toHaveBeenCalled();
  });

  it("preserves default all-migration selection when omitted", () => {
    const registered = [migration("011_previous"), migration("012_review_analysis_indexes")];
    expect(selectMigrations(registered)).toBe(registered);
  });

  it("runs selected dry-run migrations without history writes", async () => {
    const apply = vi.fn().mockResolvedValue({ version: "012_review_analysis_indexes", dryRun: true });
    const database = fakeDatabase();
    const results = await executeMigrations({
      db: database.db,
      selectedMigrations: [migration("012_review_analysis_indexes", apply)],
      dryRun: true,
    });

    expect(apply).toHaveBeenCalledWith(database.db, { dryRun: true });
    expect(database.applied.updateOne).not.toHaveBeenCalled();
    expect(results).toEqual([{ version: "012_review_analysis_indexes", dryRun: true, status: "dry-run" }]);
  });

  it("parses and validates the selector", () => {
    expect(parseOnlyMigration(["node", "runner", "--only=012_review_analysis_indexes"])).toBe("012_review_analysis_indexes");
    expect(parseOnlyMigration(["node", "runner"])).toBeNull();
    expect(() => parseOnlyMigration(["--only="])).toThrow("cannot be empty");
    expect(() => parseOnlyMigration(["--only=011", "--only=012"])).toThrow("Only one");
  });
});
