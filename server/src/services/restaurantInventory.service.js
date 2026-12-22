import mongoose from "mongoose";
import InventoryItem from "../models/InventoryItem.js";
import InventoryReservation from "../models/InventoryReservation.js";
import StockMovement from "../models/StockMovement.js";
import { convertMeasurement } from "./measurement.service.js";
import { fixed } from "./inventory.service.js";

const toNumber = (value) => Number(value?.toString?.() ?? value ?? 0);
const decimal = (value) => mongoose.Types.Decimal128.fromString(fixed(value).toFixed(3));
const fail = (message, statusCode = 409) => { const error = new Error(message); error.statusCode = statusCode; return error; };

export const reserveRecipeIngredients = async ({ menuItems, order, orderItems, session }) => {
  const requirements = new Map();
  for (const item of menuItems) {
    for (const recipeLine of item.recipe || []) {
      const orderLine = orderItems.find((entry) => String(entry.menuItem) === String(item._id));
      const inventory = await InventoryItem.findById(recipeLine.inventoryItem).select("unit densityGramsPerMl").session(session).lean();
      if (!inventory) throw fail("Recipe inventory item is unavailable", 409);
      const required = fixed(convertMeasurement(toNumber(recipeLine.quantity) * orderLine.quantity * (1 + Number(recipeLine.wasteFactor || 0)), recipeLine.unit, inventory.unit, Number(inventory.densityGramsPerMl?.toString?.() || inventory.densityGramsPerMl || 0)));
      const key = String(recipeLine.inventoryItem);
      const existing = requirements.get(key) || { item: recipeLine.inventoryItem, quantity: 0, unit: inventory.unit, menuItem: item._id };
      existing.quantity += required;
      requirements.set(key, existing);
    }
  }
  for (const requirement of requirements.values()) {
    const result = await InventoryItem.updateOne(
      { _id: requirement.item, isActive: true, $expr: { $gte: [{ $subtract: ["$quantityOnHand", { $ifNull: ["$reservedQuantity", 0] }] }, requirement.quantity] } },
      { $inc: { reservedQuantity: requirement.quantity } },
      { session },
    );
    if (result.modifiedCount !== 1) throw fail("Insufficient ingredients for this order");
    await InventoryReservation.create([{
      order: order._id, menuItem: requirement.menuItem, inventoryItem: requirement.item,
      quantity: requirement.quantity, unit: requirement.unit,
    }], { session });
  }
};

export const consumeRecipeIngredients = async ({ orderId, actorId, session }) => {
  const reservations = await InventoryReservation.find({ order: orderId, status: "RESERVED" }).session(session);
  for (const reservation of reservations) {
    const quantity = fixed(reservation.quantity);
    const quantityDecimal = decimal(quantity);
    const item = await InventoryItem.findOneAndUpdate(
      { _id: reservation.inventoryItem, reservedQuantity: { $gte: quantityDecimal }, quantityOnHand: { $gte: quantityDecimal } },
      { $inc: { reservedQuantity: decimal(-quantity), quantityOnHand: decimal(-quantity) } }, { new: true, session },
    );
    if (!item) throw fail("Reserved ingredient stock is no longer available");
    const before = fixed(toNumber(item.quantityOnHand) + quantity);
    await StockMovement.create([{
      inventoryItem: item._id, movementType: "ISSUE", quantity: quantityDecimal,
      quantityBefore: decimal(before), quantityAfter: decimal(item.quantityOnHand), quantityDelta: decimal(-quantity),
      reason: "Restaurant recipe consumption", department: "Restaurant", reference: String(orderId),
      performedBy: actorId, operationReference: `restaurant-order:${orderId}:ingredient:${item._id}`,
    }], { session });
    reservation.status = "CONSUMED";
    reservation.consumedAt = new Date();
    await reservation.save({ session });
  }
};

export const releaseRecipeIngredients = async ({ orderId, session }) => {
  const reservations = await InventoryReservation.find({ order: orderId, status: "RESERVED" }).session(session);
  for (const reservation of reservations) {
    await InventoryItem.updateOne({ _id: reservation.inventoryItem }, { $inc: { reservedQuantity: -toNumber(reservation.quantity) } }, { session });
    reservation.status = "RELEASED";
    reservation.releasedAt = new Date();
    await reservation.save({ session });
  }
};
