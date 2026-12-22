import mongoose from "mongoose";
import { describe, expect, it, beforeEach } from "vitest";
import InventoryItem from "../src/models/InventoryItem.js";
import InventoryReservation from "../src/models/InventoryReservation.js";
import StockMovement from "../src/models/StockMovement.js";
import MenuItem from "../src/models/MenuItem.js";
import FoodOrder from "../src/models/FoodOrder.js";
import FoodOrderItem from "../src/models/FoodOrderItem.js";
import KitchenOrderTicket from "../src/models/KitchenOrderTicket.js";
import RestaurantTable from "../src/models/RestaurantTable.js";
import { reserveRecipeIngredients } from "../src/services/restaurantInventory.service.js";
import { markKotReady } from "../src/services/kitchenOrderTicket.service.js";

const actor = { id: new mongoose.Types.ObjectId().toString(), roleRef: { name: "KITCHEN_STAFF", isActive: true, permissions: [{ key: "kitchen:kots:transition", isActive: true }] } };

beforeEach(async () => {
  await Promise.all([InventoryItem.deleteMany({}), InventoryReservation.deleteMany({}), StockMovement.deleteMany({}), MenuItem.deleteMany({}), FoodOrder.deleteMany({}), FoodOrderItem.deleteMany({}), KitchenOrderTicket.deleteMany({}), RestaurantTable.deleteMany({})]);
});

describe("restaurant recipe inventory lifecycle", () => {
  it("reserves 250 G per burger and consumes exactly 0.5 KG on READY", async () => {
    const inventory = await InventoryItem.create({ name: "Beef", sku: `BEEF-${Date.now()}`, category: "Food", unit: "KG", quantityOnHand: 200, reservedQuantity: 0, reorderLevel: 1, createdBy: actor.id, updatedBy: actor.id });
    const menu = await MenuItem.create({ name: "Burger", category: "Food", price: 100, recipe: [{ inventoryItem: inventory._id, quantity: 250, unit: "G" }] });
    const table = await RestaurantTable.create({ tableNumber: `T-${Date.now()}`, publicToken: `token-${Date.now()}-long`, capacity: 2 });
    const order = await FoodOrder.create({ orderNumber: `ORD-${Date.now()}`, table: table._id, session: new mongoose.Types.ObjectId(), totalAmount: 200 });
    const [orderItem] = await FoodOrderItem.create([{ order: order._id, menuItem: menu._id, name: "Burger", quantity: 2, unitPrice: 100, total: 200 }]);
    const session = await mongoose.startSession();
    try { await session.withTransaction(async () => reserveRecipeIngredients({ menuItems: [menu], order, orderItems: [orderItem], session })); } finally { await session.endSession(); }
    expect((await InventoryItem.findById(inventory._id)).reservedQuantity.toString()).toBe("0.5");
    const kot = await KitchenOrderTicket.create({ kotNumber: `KOT-${Date.now()}`, foodOrder: order._id, table: table._id, status: "PREPARING" });
    await markKotReady(kot._id, actor);
    const after = await InventoryItem.findById(inventory._id);
    expect(Number(after.quantityOnHand.toString())).toBe(199.5);
    expect(Number(after.reservedQuantity.toString())).toBe(0);
    expect(await InventoryReservation.countDocuments({ order: order._id, status: "CONSUMED" })).toBe(1);
    expect(await StockMovement.countDocuments({ reference: String(order._id), movementType: "ISSUE" })).toBe(1);
    await expect(markKotReady(kot._id, actor)).rejects.toMatchObject({ statusCode: 409 });
    expect(await StockMovement.countDocuments({ reference: String(order._id), movementType: "ISSUE" })).toBe(1);
  });

  it("rounds KOT READY stock movement quantities to the inventory precision", async () => {
    const inventory = await InventoryItem.create({ name: "Decimal ingredient", sku: `DECIMAL-${Date.now()}`, category: "Food", unit: "KG", quantityOnHand: "99.99", reservedQuantity: 0, reorderLevel: 1, createdBy: actor.id, updatedBy: actor.id });
    const menu = await MenuItem.create({ name: "Decimal dish", category: "Food", price: 100, recipe: [{ inventoryItem: inventory._id, quantity: 0.01, unit: "KG" }] });
    const table = await RestaurantTable.create({ tableNumber: `T-${Date.now()}`, publicToken: `decimal-token-${Date.now()}-long`, capacity: 2 });
    const order = await FoodOrder.create({ orderNumber: `ORD-${Date.now()}`, table: table._id, session: new mongoose.Types.ObjectId(), totalAmount: 100 });
    const [orderItem] = await FoodOrderItem.create([{ order: order._id, menuItem: menu._id, name: "Decimal dish", quantity: 1, unitPrice: 100, total: 100 }]);
    const session = await mongoose.startSession();
    try { await session.withTransaction(async () => reserveRecipeIngredients({ menuItems: [menu], order, orderItems: [orderItem], session })); } finally { await session.endSession(); }

    const kot = await KitchenOrderTicket.create({ kotNumber: `KOT-${Date.now()}`, foodOrder: order._id, table: table._id, status: "PREPARING" });
    const ready = await markKotReady(kot._id, actor);
    const after = await InventoryItem.findById(inventory._id);
    const movement = await StockMovement.findOne({ reference: String(order._id), movementType: "ISSUE" });

    expect(ready.status).toBe("READY");
    expect(after.quantityOnHand.toString()).toBe("99.980");
    expect(movement.quantity.toString()).toBe("0.010");
    expect(movement.quantityBefore.toString()).toBe("99.990");
    expect(movement.quantityAfter.toString()).toBe("99.980");
    expect(await StockMovement.countDocuments({ reference: String(order._id), movementType: "ISSUE" })).toBe(1);
  });

  it("rolls back the KOT transition when reserved stock cannot be consumed", async () => {
    const inventory = await InventoryItem.create({ name: "Unavailable ingredient", sku: `ROLLBACK-${Date.now()}`, category: "Food", unit: "KG", quantityOnHand: "10.00", reservedQuantity: 0, reorderLevel: 1, createdBy: actor.id, updatedBy: actor.id });
    const menu = await MenuItem.create({ name: "Unavailable dish", category: "Food", price: 100, recipe: [{ inventoryItem: inventory._id, quantity: 0.01, unit: "KG" }] });
    const table = await RestaurantTable.create({ tableNumber: `T-${Date.now()}`, publicToken: `rollback-token-${Date.now()}-long`, capacity: 2 });
    const order = await FoodOrder.create({ orderNumber: `ORD-${Date.now()}`, table: table._id, session: new mongoose.Types.ObjectId(), totalAmount: 100 });
    const [orderItem] = await FoodOrderItem.create([{ order: order._id, menuItem: menu._id, name: "Unavailable dish", quantity: 1, unitPrice: 100, total: 100 }]);
    const session = await mongoose.startSession();
    try { await session.withTransaction(async () => reserveRecipeIngredients({ menuItems: [menu], order, orderItems: [orderItem], session })); } finally { await session.endSession(); }
    await InventoryItem.updateOne({ _id: inventory._id }, { $set: { reservedQuantity: 0 } });

    const kot = await KitchenOrderTicket.create({ kotNumber: `KOT-${Date.now()}`, foodOrder: order._id, table: table._id, status: "PREPARING" });
    await expect(markKotReady(kot._id, actor)).rejects.toMatchObject({ statusCode: 409 });

    expect((await KitchenOrderTicket.findById(kot._id)).status).toBe("PREPARING");
    expect((await FoodOrder.findById(order._id)).status).toBe("PREPARING");
    expect((await InventoryItem.findById(inventory._id)).quantityOnHand.toString()).toBe("10.00");
    expect(await StockMovement.countDocuments({ reference: String(order._id), movementType: "ISSUE" })).toBe(0);
  });
});
