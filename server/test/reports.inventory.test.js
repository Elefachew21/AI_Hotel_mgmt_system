import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import InventoryItem from "../src/models/InventoryItem.js";
import StockMovement from "../src/models/StockMovement.js";
import { listItems } from "../src/services/inventory.service.js";
import { getInventoryReport } from "../src/services/reports.service.js";

const actor = {
  id: new mongoose.Types.ObjectId().toString(),
  roleRef: {
    name: "INVENTORY_REPORT_TEST",
    isActive: true,
    permissions: ["inventory:items:read"].map((key) => ({ key, isActive: true })),
  },
};
const id = () => new mongoose.Types.ObjectId();
const item = (overrides = {}) => InventoryItem.create({
  name: "Inventory test item",
  sku: `REPORT-${id()}`,
  category: "TEST",
  unit: "KG",
  quantityOnHand: mongoose.Types.Decimal128.fromString("10"),
  reorderLevel: mongoose.Types.Decimal128.fromString("5"),
  isActive: true,
  lowStockActive: false,
  createdBy: id(),
  updatedBy: id(),
  ...overrides,
});

beforeEach(async () => {
  await Promise.all([InventoryItem.deleteMany({}), StockMovement.deleteMany({})]);
});

describe("inventory report stock alerts", () => {
  it("classifies current quantities consistently with the inventory list", async () => {
    const beef = await item({ name: "Beef", sku: "INV_012", category: "Fasting Food", quantityOnHand: mongoose.Types.Decimal128.fromString("14.125"), reorderLevel: mongoose.Types.Decimal128.fromString("15"), lowStockActive: false });
    await item({ sku: "EQUAL", quantityOnHand: mongoose.Types.Decimal128.fromString("5"), reorderLevel: mongoose.Types.Decimal128.fromString("5") });
    await item({ sku: "HEALTHY", quantityOnHand: mongoose.Types.Decimal128.fromString("5.001"), reorderLevel: mongoose.Types.Decimal128.fromString("5") });
    await item({ sku: "EMPTY", quantityOnHand: mongoose.Types.Decimal128.fromString("0"), reorderLevel: mongoose.Types.Decimal128.fromString("1") });
    await item({ sku: "INACTIVE", quantityOnHand: mongoose.Types.Decimal128.fromString("1"), reorderLevel: mongoose.Types.Decimal128.fromString("2"), isActive: false });
    await InventoryItem.collection.insertOne({ name: "Missing reorder", sku: "MISSING", category: "TEST", unit: "KG", quantityOnHand: mongoose.Types.Decimal128.fromString("1"), isActive: true, createdBy: id(), updatedBy: id(), createdAt: new Date(), updatedAt: new Date() });

    const list = await listItems({ lowStock: "true", isActive: "true", page: "1", limit: "20" });
    const report = await getInventoryReport(actor, "DAILY");
    const alerts = report.current.lowItems;

    expect(list.items.map((entry) => entry.sku)).toEqual(expect.arrayContaining(["INV_012", "EQUAL", "EMPTY"]));
    expect(list.items).not.toEqual(expect.arrayContaining([expect.objectContaining({ sku: "HEALTHY" }), expect.objectContaining({ sku: "MISSING" })]));
    expect(report.current.status).toEqual(expect.arrayContaining([
      { status: "OUT_OF_STOCK", count: 1 },
      { status: "LOW_STOCK", count: 2 },
      { status: "HEALTHY", count: 2 },
    ]));
    expect(alerts).toEqual(expect.arrayContaining([
      expect.objectContaining({ _id: beef._id, sku: "INV_012", quantityOnHand: "14.125", reorderLevel: "15", unit: "KG", alertClassification: "LOW_STOCK" }),
      expect.objectContaining({ sku: "EQUAL", alertClassification: "LOW_STOCK" }),
      expect.objectContaining({ sku: "EMPTY", alertClassification: "OUT_OF_STOCK" }),
    ]));
    expect(alerts).not.toEqual(expect.arrayContaining([expect.objectContaining({ sku: "HEALTHY" }), expect.objectContaining({ sku: "INACTIVE" }), expect.objectContaining({ sku: "MISSING" })]));
  });
});
