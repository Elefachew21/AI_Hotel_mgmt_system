import { beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import InventoryItem from "../src/models/InventoryItem.js";
import Supplier from "../src/models/Supplier.js";
import StockMovement from "../src/models/StockMovement.js";
import AuditLog from "../src/models/AuditLog.js";
import Notification from "../src/models/Notification.js";
import User from "../src/models/User.js";
import Role from "../src/models/Role.js";
import Permission from "../src/models/Permission.js";
import { createItem, receiveStock, issueStock, adjustStock, listItems, createSupplier } from "../src/services/inventory.service.js";
import { MEDIA_OWNER_TYPES, MEDIA_PURPOSES } from "../src/media/media.constants.js";
import { resourceIdFor } from "../src/controllers/inventory.controller.js";

const actor = {
  id: new mongoose.Types.ObjectId().toString(),
  role: "MANAGER",
  roleRef: {
    name: "MANAGER",
    isActive: true,
    permissions: [
      "inventory:items:create", "inventory:items:update", "inventory:suppliers:create",
      "inventory:suppliers:update", "inventory:receive", "inventory:issue", "inventory:adjust",
    ].map((key) => ({ key, isActive: true })),
  },
};
const makeItem = (overrides = {}) => createItem({ actor, data: { name: "Housekeeping soap", sku: `SOAP-${Date.now()}-${Math.random()}`, category: "AMENITIES", unit: "UNIT", quantityOnHand: "10", reorderLevel: "3", ...overrides } });

beforeEach(async () => {
  await Promise.all([InventoryItem.deleteMany({}), Supplier.deleteMany({}), StockMovement.deleteMany({}), AuditLog.deleteMany({}), Notification.deleteMany({ type: "INVENTORY_LOW_STOCK" })]);
});

const createRecipient = async (role, label = role) => {
  const permissions = role === "MANAGER" ? [await Permission.findOneAndUpdate(
    { key: "inventory:low-stock:read" },
    { $set: { key: "inventory:low-stock:read", name: "inventory:low-stock:read", module: "Inventory", description: "inventory:low-stock:read", isActive: true } },
    { upsert: true, new: true },
  )] : [];
  const roleDoc = await Role.create({ name: `${role}_${new mongoose.Types.ObjectId()}`, displayName: role, permissions: permissions.map((permission) => permission._id), isActive: true });
  return User.create({
  firstName: "Inventory",
  lastName: label,
  email: `${role.toLowerCase()}-${new mongoose.Types.ObjectId()}@example.invalid`,
  passwordHash: "test-password-hash",
  role,
  roleRef: roleDoc._id,
  status: "ACTIVE",
  emailVerified: true,
  });
};

describe("inventory transactional stock operations", () => {
  it("extracts event resource IDs from supported controller result shapes", () => {
    const itemId = new mongoose.Types.ObjectId();
    const movementId = new mongoose.Types.ObjectId();
    expect(resourceIdFor({ _id: itemId })).toEqual(itemId);
    expect(resourceIdFor({ item: { _id: itemId } })).toEqual(itemId);
    expect(resourceIdFor({ movement: { _id: movementId } })).toEqual(movementId);
  });

  it("normalizes SKUs and records receipts and issues atomically", async () => {
    const item = await makeItem({ sku: "  soap-001  " });
    expect(item.sku).toBe("SOAP-001");
    const supplier = await createSupplier({ actor, data: { name: "Example Supplier" } });
    const receipt = await receiveStock({ actor, itemId: item._id, quantity: "2.125", supplierId: supplier._id, reason: "Delivery", operationReference: "receipt-1" });
    expect(receipt.item.quantityOnHand.toString()).toBe("12.125");
    const issue = await issueStock({ actor, itemId: item._id, quantity: "1.125", department: "HOUSEKEEPING", reason: "Daily issue", operationReference: "issue-1" });
    expect(issue.item.quantityOnHand.toString()).toBe("11.000");
    expect(await StockMovement.countDocuments({ inventoryItem: item._id })).toBe(2);
  });

  it("rejects insufficient stock and stale adjustments", async () => {
    const item = await makeItem({ quantityOnHand: "5", reorderLevel: "1" });
    await expect(issueStock({ actor, itemId: item._id, quantity: "6", department: "KITCHEN", reason: "Too much", operationReference: "issue-too-much" })).rejects.toMatchObject({ statusCode: 409 });
    await receiveStock({ actor, itemId: item._id, quantity: "1", operationReference: "receipt-2" });
    await expect(adjustStock({ actor, itemId: item._id, expectedQuantity: "5", quantityAfter: "2", reason: "Stale count", operationReference: "adjust-stale" })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("prevents duplicate domain operations and concurrent over-issue", async () => {
    const item = await makeItem({ quantityOnHand: "10", reorderLevel: "2" });
    const first = receiveStock({ actor, itemId: item._id, quantity: "1", operationReference: "same-operation" });
    const duplicate = receiveStock({ actor, itemId: item._id, quantity: "1", operationReference: "same-operation" });
    const settled = await Promise.allSettled([first, duplicate]);
    expect(settled.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const updated = await InventoryItem.findById(item._id);
    expect(updated.quantityOnHand.toString()).toBe("11.000");

    const results = await Promise.allSettled([
      issueStock({ actor, itemId: item._id, quantity: "8", department: "KITCHEN", reason: "Concurrent A", operationReference: "issue-a" }),
      issueStock({ actor, itemId: item._id, quantity: "8", department: "KITCHEN", reason: "Concurrent B", operationReference: "issue-b" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(Number((await InventoryItem.findById(item._id)).quantityOnHand.toString())).toBeGreaterThanOrEqual(0);
  });

  it("uses live decimal quantity and reorder values for low-stock filtering", async () => {
    await makeItem({ name: "Beef", sku: "INV_012", category: "Fasting Food", unit: "KG", quantityOnHand: "14.125", reorderLevel: "15" });
    await makeItem({ sku: "EQUAL-1", quantityOnHand: "5", reorderLevel: "5" });
    await makeItem({ sku: "ABOVE-1", quantityOnHand: "5.001", reorderLevel: "5" });
    await makeItem({ sku: "ZERO-1", quantityOnHand: "0", reorderLevel: "1" });
    await makeItem({ sku: "INACTIVE-1", quantityOnHand: "1", reorderLevel: "2", isActive: false });
    await InventoryItem.collection.insertOne({
      name: "Missing reorder",
      sku: "MISSING-REORDER",
      category: "TEST",
      unit: "UNIT",
      quantityOnHand: mongoose.Types.Decimal128.fromString("0"),
      isActive: true,
      createdBy: new mongoose.Types.ObjectId(),
      updatedBy: new mongoose.Types.ObjectId(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const allLow = await listItems({ lowStock: "true", page: "1", limit: "2" });
    expect(allLow.pagination.total).toBe(4);
    expect(allLow.pagination.pages).toBe(2);
    expect(allLow.items).toHaveLength(2);

    const activeLow = await listItems({ lowStock: "true", isActive: "true", page: "1", limit: "20" });
    expect(activeLow.pagination.total).toBe(3);
    expect(activeLow.items.map((item) => item.sku)).toEqual(expect.arrayContaining(["INV_012", "EQUAL-1", "ZERO-1"]));
    expect(activeLow.items).not.toEqual(expect.arrayContaining([expect.objectContaining({ sku: "ABOVE-1" }), expect.objectContaining({ sku: "MISSING-REORDER" })]));

    const beef = await listItems({ lowStock: "true", search: "INV_012", category: "Fasting Food", isActive: "true", page: "1", limit: "20" });
    expect(beef.pagination.total).toBe(1);
    expect(beef.items[0]).toMatchObject({ sku: "INV_012", category: "Fasting Food" });
  });

  it("notifies management when stock crosses down to the reorder level", async () => {
    const manager = await createRecipient("MANAGER");
    const receptionist = await createRecipient("RECEPTIONIST");
    const item = await makeItem({ quantityOnHand: "5", reorderLevel: "3" });

    await receiveStock({ actor, itemId: item._id, quantity: "1", operationReference: "low-receipt-above" });
    expect(await Notification.countDocuments({ type: "INVENTORY_LOW_STOCK" })).toBe(0);

    await issueStock({ actor, itemId: item._id, quantity: "3", department: "HOUSEKEEPING", reason: "Threshold issue", operationReference: "low-issue-threshold" });
    const notifications = await Notification.find({ type: "INVENTORY_LOW_STOCK", recipient: manager._id });
    expect(notifications).toHaveLength(1);
    expect(notifications[0].recipient.toString()).toBe(manager._id.toString());
    expect(await Notification.countDocuments({ recipient: receptionist._id })).toBe(0);
    expect((await InventoryItem.findById(item._id)).lowStockActive).toBe(true);
  });

  it("does not duplicate notifications while stock remains low", async () => {
    const manager = await createRecipient("MANAGER");
    const item = await makeItem({ quantityOnHand: "5", reorderLevel: "3" });

    await issueStock({ actor, itemId: item._id, quantity: "2", department: "KITCHEN", reason: "First low issue", operationReference: "low-cycle-issue-1" });
    await issueStock({ actor, itemId: item._id, quantity: "0.500", department: "KITCHEN", reason: "Second low issue", operationReference: "low-cycle-issue-2" });
    await receiveStock({ actor, itemId: item._id, quantity: "0.250", operationReference: "low-cycle-receipt-still-low" });

    expect(await Notification.countDocuments({ type: "INVENTORY_LOW_STOCK", recipient: manager._id })).toBe(1);
    expect((await InventoryItem.findById(item._id)).quantityOnHand.toString()).toBe("2.750");
  });

  it("resets the notification cycle after replenishment and notifies again on a later crossing", async () => {
    const manager = await createRecipient("MANAGER");
    const item = await makeItem({ quantityOnHand: "5", reorderLevel: "3" });

    await issueStock({ actor, itemId: item._id, quantity: "2", department: "KITCHEN", reason: "First low cycle", operationReference: "cycle-one-issue" });
    expect(await Notification.countDocuments({ type: "INVENTORY_LOW_STOCK", recipient: manager._id })).toBe(1);

    await receiveStock({ actor, itemId: item._id, quantity: "2", operationReference: "cycle-reset-receipt" });
    expect((await InventoryItem.findById(item._id)).lowStockActive).toBe(false);

    await issueStock({ actor, itemId: item._id, quantity: "3", department: "KITCHEN", reason: "Second low cycle", operationReference: "cycle-two-issue" });
    const itemAfter = await InventoryItem.findById(item._id);
    expect(itemAfter.lowStockActive).toBe(true);
    expect(itemAfter.lowStockCycle).toBe(2);
    expect(await Notification.countDocuments({ type: "INVENTORY_LOW_STOCK", recipient: manager._id })).toBe(2);
  });

  it("preserves three-decimal quantities and leaves no notification after a failed operation", async () => {
    await createRecipient("MANAGER");
    const item = await makeItem({ quantityOnHand: "5.125", reorderLevel: "3.000" });

    await receiveStock({ actor, itemId: item._id, quantity: "0.125", operationReference: "decimal-receipt" });
    expect((await InventoryItem.findById(item._id)).quantityOnHand.toString()).toBe("5.250");
    await expect(issueStock({ actor, itemId: item._id, quantity: "6", department: "KITCHEN", reason: "Invalid issue", operationReference: "failed-low-issue" })).rejects.toMatchObject({ statusCode: 409 });

    const unchanged = await InventoryItem.findById(item._id);
    expect(unchanged.quantityOnHand.toString()).toBe("5.250");
    expect(unchanged.lowStockActive).toBe(false);
    expect(await StockMovement.countDocuments({ inventoryItem: item._id })).toBe(1);
    expect(await Notification.countDocuments({ type: "INVENTORY_LOW_STOCK" })).toBe(0);
  });
});

describe("inventory shared media ownership", () => {
  it("allowlists inventory image ownership without creating a provider-specific integration", () => {
    expect(MEDIA_OWNER_TYPES).toContain("InventoryItem");
    expect(MEDIA_PURPOSES).toContain("PRODUCT_IMAGE");
  });
});
