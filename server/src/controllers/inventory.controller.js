import { executeIdempotently, toPlain } from "../services/idempotency.service.js";
import * as inventory from "../services/inventory.service.js";
import { emitFeatureEvent } from "../realtime/feature.events.js";

export const resourceIdFor = (value) =>
  value?._id || value?.item?._id || value?.movement?._id || null;

const run = async ({ req, res, next, operation, payload, work, statusCode = 200, event = null }) => {
  try {
    const result = await executeIdempotently({ req, operation, payload, execute: async () => { const value = await work(); return { statusCode, resourceId: resourceIdFor(value), body: { success: true, data: value } }; } });
    if (event && !result.replay) {
      emitFeatureEvent("inventory", event, {
        eventId: `inventory:${result.resourceId}:${event}`,
        resourceId: result.resourceId,
        occurredAt: new Date().toISOString(),
        actorId: req.user.id,
      });
    }
    return res.status(result.statusCode).json({ ...result.body, replay: result.replay || undefined });
  } catch (error) { return next(error); }
};

export const createItem = (req, res, next) => run({ req, res, next, operation: "inventory.item.create", payload: req.body, work: async () => ({ item: toPlain(await inventory.createItem({ actor: req.user, data: req.body })) }), statusCode: 201, event: "item-created" });
export const listItems = async (req, res, next) => { try { return res.json({ success: true, data: await inventory.listItems(req.query) }); } catch (error) { return next(error); } };
export const getItem = async (req, res, next) => { try { return res.json({ success: true, data: { item: toPlain(await inventory.getItem(req.params.id)) } }); } catch (error) { return next(error); } };
export const updateItem = (req, res, next) => run({ req, res, next, operation: "inventory.item.update", payload: { id: req.params.id, ...req.body }, work: async () => ({ item: toPlain(await inventory.updateItem({ actor: req.user, itemId: req.params.id, data: req.body })) }), event: "item-updated" });

export const createSupplier = (req, res, next) => run({ req, res, next, operation: "inventory.supplier.create", payload: req.body, work: async () => ({ supplier: toPlain(await inventory.createSupplier({ actor: req.user, data: req.body })) }), statusCode: 201 });
export const listSuppliers = async (req, res, next) => { try { return res.json({ success: true, data: await inventory.listSuppliers(req.query) }); } catch (error) { return next(error); } };
export const getSupplier = async (req, res, next) => { try { return res.json({ success: true, data: { supplier: toPlain(await inventory.getSupplier(req.params.id)) } }); } catch (error) { return next(error); } };
export const updateSupplier = (req, res, next) => run({ req, res, next, operation: "inventory.supplier.update", payload: { id: req.params.id, ...req.body }, work: async () => ({ supplier: toPlain(await inventory.updateSupplier({ actor: req.user, supplierId: req.params.id, data: req.body })) }) });

export const receive = (req, res, next) => run({ req, res, next, operation: "inventory.stock.receive", payload: { itemId: req.params.id, ...req.body }, work: async () => { const result = await inventory.receiveStock({ actor: req.user, itemId: req.params.id, ...req.body, supplierId: req.body.supplier, operationReference: req.body.operationReference || `${req.user.id}:${req.id}`, requestId: req.id }); return { item: toPlain(result.item), movement: toPlain(result.movement) }; }, event: "stock-received" });
export const issue = (req, res, next) => run({ req, res, next, operation: "inventory.stock.issue", payload: { itemId: req.params.id, ...req.body }, work: async () => { const result = await inventory.issueStock({ actor: req.user, itemId: req.params.id, ...req.body, operationReference: req.body.operationReference || `${req.user.id}:${req.id}`, requestId: req.id }); return { item: toPlain(result.item), movement: toPlain(result.movement) }; }, event: "stock-issued" });
export const adjust = (req, res, next) => run({ req, res, next, operation: "inventory.stock.adjust", payload: { itemId: req.params.id, ...req.body }, work: async () => { const result = await inventory.adjustStock({ actor: req.user, itemId: req.params.id, ...req.body, operationReference: req.body.operationReference || `${req.user.id}:${req.id}`, requestId: req.id }); return { item: toPlain(result.item), movement: toPlain(result.movement) }; }, event: "stock-adjusted" });
export const movements = async (req, res, next) => { try { return res.json({ success: true, data: await inventory.listMovements({ query: req.query }) }); } catch (error) { return next(error); } };
export const itemMovements = async (req, res, next) => { try { return res.json({ success: true, data: await inventory.listMovements({ itemId: req.params.id, query: req.query }) }); } catch (error) { return next(error); } };
export const lowStock = async (req, res, next) => { try { return res.json({ success: true, data: await inventory.listItems({ ...req.query, lowStock: "true" }) }); } catch (error) { return next(error); } };

export const uploadImages = (req, res, next) => run({ req, res, next, operation: "inventory.item.images.create", payload: { itemId: req.params.id, files: (req.inventoryFiles || []).map(({ contentHash, mimeType, fileSize }) => ({ contentHash, mimeType, fileSize })) }, work: async () => { if (!req.inventoryFiles?.length) { const error = Object.assign(new Error("At least one image is required"), { statusCode: 400 }); throw error; } const results = []; for (const file of req.inventoryFiles) results.push(await inventory.addItemImage({ actor: req.user, itemId: req.params.id, file })); return { mediaAssetIds: results.map((result) => result.asset._id) }; }, statusCode: 201 });
export const image = async (req, res, next) => { try { const result = await inventory.readItemImage({ itemId: req.params.id, assetId: req.params.assetId, variant: req.params.variant || "ORIGINAL" }); return res.type(result.variant.mimeType).send(result.buffer); } catch (error) { return next(error); } };
