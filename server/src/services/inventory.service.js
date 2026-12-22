import mongoose from "mongoose";
import InventoryItem from "../models/InventoryItem.js";
import Supplier from "../models/Supplier.js";
import StockMovement from "../models/StockMovement.js";
import { createNotification } from "./notification.service.js";
import { recordAuditEvent } from "./auditLog.service.js";
import { persistImageForOwner } from "../media/media.service.js";
import { readMediaAsset } from "../media/delivery/media.delivery.service.js";
import MediaReference from "../models/MediaReference.js";
import { assertActivePermission, findActiveUsersWithPermission } from "./permission.service.js";

const error = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const id = (value, label) => { if (!mongoose.isValidObjectId(value)) throw error(`${label} is invalid`, 400); return value; };
const decimal = (value) => mongoose.Types.Decimal128.fromString(String(value));
const number = (value) => Number(value?.toString?.() ?? value);
export const fixed = (value) => Number(number(value).toFixed(3));
const actorRole = (actor) => actor?.roleRef?.name || actor?.role;
const sessionOptions = (session) => ({ session });
const pagination = (query) => { const page = Math.max(Number.parseInt(query.page, 10) || 1, 1); const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100); return { page, limit, skip: (page - 1) * limit }; };
const plain = (value) => value?.toObject ? value.toObject() : value;

const notifyLowStock = async (item) => {
  if (!item.lowStockActive) return;
  const users = await findActiveUsersWithPermission("inventory:low-stock:read");
  for (const recipient of users) {
    await createNotification({ recipient: recipient._id, type: "INVENTORY_LOW_STOCK", title: "Low inventory stock", message: `${item.name} (${item.sku}) is at or below its reorder level`, resourceType: "InventoryItem", resourceId: item._id, eventId: `inventory:${item._id}:low-stock:${item.lowStockCycle}:${recipient._id}` });
  }
};

const itemQuery = (query) => {
  const filter = {};
  if (query.category) filter.category = query.category;
  if (query.isActive !== undefined) filter.isActive = query.isActive === "true";
  if (query.lowStock === "true") filter.$expr = { $lte: ["$quantityOnHand", "$reorderLevel"] };
  if (query.search) filter.$or = [{ name: { $regex: query.search, $options: "i" } }, { sku: { $regex: query.search, $options: "i" } }];
  return filter;
};

export const createItem = async ({ actor, data }) => {
  assertActivePermission(actor, "inventory:items:create");
  const created = await InventoryItem.create({ ...data, sku: data.sku.trim().toUpperCase(), quantityOnHand: decimal(data.quantityOnHand || "0"), reorderLevel: decimal(data.reorderLevel), createdBy: actor.id, updatedBy: actor.id, lowStockActive: number(data.quantityOnHand || 0) <= number(data.reorderLevel) });
  await recordAuditEvent({ actor: actor.id, actorRole: actorRole(actor), action: "INVENTORY_ITEM_CREATED", resourceType: "InventoryItem", resourceId: created._id, details: { sku: created.sku } });
  return created;
};

export const listItems = async (query = {}) => { const { page, limit, skip } = pagination(query); const filter = itemQuery(query); const [items, total] = await Promise.all([InventoryItem.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit), InventoryItem.countDocuments(filter)]); items.forEach((item) => { item.lowStockActive = number(item.quantityOnHand) <= number(item.reorderLevel); }); return { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } }; };
export const getItem = async (itemId) => { const item = await InventoryItem.findById(id(itemId, "Inventory item")); if (!item) throw error("Inventory item not found", 404); return item; };

export const updateItem = async ({ actor, itemId, data }) => {
  assertActivePermission(actor, "inventory:items:update");
  const item = await getItem(itemId);
  if (data.isActive === false && number(item.quantityOnHand) > 0) throw error("Inventory item with stock cannot be deactivated", 409);
  if (data.isActive === true) item.isActive = true;
  for (const key of ["name", "category", "description", "unit", "reorderLevel", "densityGramsPerMl"]) if (data[key] !== undefined) item[key] = ["reorderLevel", "densityGramsPerMl"].includes(key) && data[key] !== null && data[key] !== "" ? decimal(data[key]) : data[key];
  item.lowStockActive = number(item.quantityOnHand) <= number(item.reorderLevel);
  if (data.isActive !== undefined) item.isActive = data.isActive;
  item.updatedBy = actor.id;
  await item.save();
  await recordAuditEvent({ actor: actor.id, actorRole: actorRole(actor), action: "INVENTORY_ITEM_UPDATED", resourceType: "InventoryItem", resourceId: item._id, details: { sku: item.sku } });
  return item;
};

export const createSupplier = async ({ actor, data }) => { assertActivePermission(actor, "inventory:suppliers:create"); const supplier = await Supplier.create({ ...data, createdBy: actor.id, updatedBy: actor.id }); await recordAuditEvent({ actor: actor.id, actorRole: actorRole(actor), action: "SUPPLIER_CREATED", resourceType: "Supplier", resourceId: supplier._id, details: { name: supplier.name } }); return supplier; };
export const listSuppliers = async (query = {}) => { const { page, limit, skip } = pagination(query); const filter = query.isActive === undefined ? {} : { isActive: query.isActive === "true" }; const [suppliers, total] = await Promise.all([Supplier.find(filter).sort({ name: 1 }).skip(skip).limit(limit), Supplier.countDocuments(filter)]); return { suppliers, pagination: { page, limit, total, pages: Math.ceil(total / limit) } }; };
export const getSupplier = async (supplierId) => { const supplier = await Supplier.findById(id(supplierId, "Supplier")); if (!supplier) throw error("Supplier not found", 404); return supplier; };
export const updateSupplier = async ({ actor, supplierId, data }) => { assertActivePermission(actor, "inventory:suppliers:update"); const supplier = await getSupplier(supplierId); Object.assign(supplier, data, { updatedBy: actor.id }); await supplier.save(); await recordAuditEvent({ actor: actor.id, actorRole: actorRole(actor), action: "SUPPLIER_UPDATED", resourceType: "Supplier", resourceId: supplier._id, details: { name: supplier.name, isActive: supplier.isActive } }); return supplier; };

const performMovement = async ({ actor, itemId, type, quantity, expectedQuantity, quantityAfter, supplierId, reason, department, reference, operationReference, requestId }) => {
  assertActivePermission(actor, { RECEIPT: "inventory:receive", ISSUE: "inventory:issue", ADJUSTMENT: "inventory:adjust" }[type]);
  id(itemId, "Inventory item");
  if (!operationReference?.trim()) throw error("operationReference is required", 400);
  const session = await mongoose.startSession(); let result; let enteredLow = false;
  try {
    await session.withTransaction(async () => {
      const item = await InventoryItem.findById(itemId).session(session);
      if (!item || !item.isActive) throw error("Inventory item not found or inactive", 404);
      const before = fixed(item.quantityOnHand);
      if (type === "ADJUSTMENT" && fixed(expectedQuantity) !== before) throw error("Inventory quantity changed; retry with the current quantity", 409);
      const delta = type === "RECEIPT" ? fixed(quantity) : type === "ISSUE" ? -fixed(quantity) : fixed(quantityAfter) - before;
      const after = before + delta;
      if (after < 0) throw error("Insufficient stock", 409);
      if (type === "ISSUE" && !department?.trim()) throw error("Department is required", 400);
      if (type === "ADJUSTMENT" && !reason?.trim()) throw error("Reason is required", 400);
      if (supplierId) { id(supplierId, "Supplier"); const supplier = await Supplier.findOne({ _id: supplierId, isActive: true }).session(session); if (!supplier) throw error("Supplier not found or inactive", 404); }
      const wasLow = item.lowStockActive;
      const nowLow = after <= fixed(item.reorderLevel);
      const filter = type === "ISSUE"
        ? { $and: [{ _id: item._id }, { quantityOnHand: item.quantityOnHand }, { quantityOnHand: { $gte: decimal(quantity) } }] }
        : { _id: item._id, quantityOnHand: item.quantityOnHand };
      const updated = await InventoryItem.findOneAndUpdate(filter, { $set: { quantityOnHand: decimal(after.toFixed(3)), updatedBy: actor.id, lowStockActive: nowLow, lowStockCycle: nowLow && !wasLow ? item.lowStockCycle + 1 : item.lowStockCycle } }, { new: true, session });
      if (!updated) throw error("Inventory item changed concurrently; retry", 409);
      const [movement] = await StockMovement.create([{ inventoryItem: item._id, movementType: type, quantity: decimal(type === "ADJUSTMENT" ? Math.abs(delta).toFixed(3) : quantity), quantityBefore: decimal(before.toFixed(3)), quantityAfter: decimal(after.toFixed(3)), quantityDelta: decimal(delta.toFixed(3)), supplier: supplierId || null, reason: reason || null, department: department || null, reference: reference || null, performedBy: actor.id, operationReference }], sessionOptions(session));
      await recordAuditEvent({ actor: actor.id, actorRole: actorRole(actor), action: `INVENTORY_${type}`, resourceType: "StockMovement", resourceId: movement._id, requestId, details: { itemId: item._id, quantityBefore: before, quantityAfter: after, movementType: type }, session });
      result = { item: updated, movement }; enteredLow = nowLow && !wasLow;
    });
  } catch (failure) {
    if (failure?.code === 11000) throw error("This stock operation reference has already been used", 409);
    throw failure;
  } finally { await session.endSession(); }
  if (enteredLow) await notifyLowStock(result.item);
  return result;
};

export const receiveStock = (args) => performMovement({ ...args, type: "RECEIPT" });
export const issueStock = (args) => performMovement({ ...args, type: "ISSUE" });
export const adjustStock = (args) => performMovement({ ...args, type: "ADJUSTMENT" });

export const listMovements = async ({ itemId, query = {} } = {}) => { const { page, limit, skip } = pagination(query); const filter = {}; if (itemId) filter.inventoryItem = id(itemId, "Inventory item"); if (query.movementType) filter.movementType = query.movementType; const [movements, total] = await Promise.all([StockMovement.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate("inventoryItem", "name sku").populate("supplier", "name").populate("performedBy", "firstName lastName"), StockMovement.countDocuments(filter)]); return { movements, pagination: { page, limit, total, pages: Math.ceil(total / limit) } }; };

export const addItemImage = async ({ actor, itemId, file }) => { assertActivePermission(actor, "inventory:items:update"); const item = await getItem(itemId); const result = await persistImageForOwner({ ...file, createdBy: actor.id, ownerType: "InventoryItem", ownerId: item._id, purpose: "PRODUCT_IMAGE" }); return { asset: result.asset, item }; };
export const readItemImage = async ({ itemId, assetId, variant = "ORIGINAL" }) => { const item = await getItem(itemId); const reference = await MediaReference.findOne({ mediaAsset: id(assetId, "Media asset"), ownerType: "InventoryItem", ownerId: item._id, purpose: "PRODUCT_IMAGE" }); if (!reference) throw error("Media not found", 404); return readMediaAsset(reference.mediaAsset, variant); };

export { plain };
