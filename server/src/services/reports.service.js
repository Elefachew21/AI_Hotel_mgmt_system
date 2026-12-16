import Folio from "../models/Folio.js";
import FolioItem from "../models/FolioItem.js";
import InventoryItem from "../models/InventoryItem.js";
import Payment from "../models/Payment.js";
import StockMovement from "../models/StockMovement.js";
import { assertActivePermission, hasActivePermission } from "./permission.service.js";

const DAY = 86400000;
const validPeriods = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];

export const reportPeriod = (period = "DAILY", now = new Date()) => {
  const key = validPeriods.includes(String(period).toUpperCase()) ? String(period).toUpperCase() : "DAILY";
  const year = now.getUTCFullYear(); const month = now.getUTCMonth(); const day = now.getUTCDate();
  let start;
  if (key === "WEEKLY") { start = new Date(Date.UTC(year, month, day)); start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7)); }
  else if (key === "MONTHLY") start = new Date(Date.UTC(year, month, 1));
  else if (key === "YEARLY") start = new Date(Date.UTC(year, 0, 1));
  else start = new Date(Date.UTC(year, month, day));
  const end = key === "WEEKLY" ? new Date(start.getTime() + 7 * DAY) : key === "MONTHLY" ? new Date(Date.UTC(year, month + 1, 1)) : key === "YEARLY" ? new Date(Date.UTC(year + 1, 0, 1)) : new Date(start.getTime() + DAY);
  const length = end.getTime() - start.getTime();
  return { key, start, end, previousStart: new Date(start.getTime() - length), previousEnd: start, timeZone: "UTC" };
};

const number = (value) => Number(value || 0);
const permissionError = () => Object.assign(new Error("You do not have permission to view this report"), { statusCode: 403 });
const assertReportPermission = (actor, permissions) => { if (!permissions.some((permission) => hasActivePermission(actor, permission))) throw permissionError(); };

const paymentSummary = async ({ start, end }) => {
  const match = { status: "COMPLETED", paidAt: { $gte: start, $lt: end } };
  const [total, byMethod, timeline, refunds] = await Promise.all([
    Payment.aggregate([{ $match: match }, { $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } } }]),
    Payment.aggregate([{ $match: match }, { $group: { _id: "$method", amount: { $sum: "$amount" }, count: { $sum: 1 } } }, { $sort: { amount: -1 } }]),
    Payment.aggregate([{ $match: match }, { $group: { _id: { $dateToString: { date: "$paidAt", format: "%Y-%m-%d", timezone: "UTC" } }, amount: { $sum: "$amount" }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Payment.aggregate([{ $match: { status: "REFUNDED", paidAt: { $gte: start, $lt: end } } }, { $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } } }]),
  ]);
  return { collected: { amount: number(total[0]?.amount), count: total[0]?.count || 0 }, byMethod: byMethod.map((row) => ({ method: row._id, amount: number(row.amount), count: row.count })), timeline: timeline.map((row) => ({ date: row._id, amount: number(row.amount), count: row.count })), refunded: { amount: number(refunds[0]?.amount), count: refunds[0]?.count || 0 } };
};

const outstanding = async () => {
  const openFolios = await Folio.find({ status: "OPEN" }).select("_id").lean();
  const ids = openFolios.map(({ _id }) => _id);
  if (!ids.length) return { amount: 0, count: 0 };
  const [charges, payments] = await Promise.all([
    FolioItem.aggregate([{ $match: { folio: { $in: ids } } }, { $group: { _id: "$folio", amount: { $sum: "$total" } } }]),
    Payment.aggregate([{ $match: { folio: { $in: ids }, status: "COMPLETED" } }, { $group: { _id: "$folio", amount: { $sum: "$amount" } } }]),
  ]);
  const paid = new Map(payments.map((row) => [String(row._id), number(row.amount)]));
  return { amount: charges.reduce((sum, row) => sum + Math.max(number(row.amount) - (paid.get(String(row._id)) || 0), 0), 0), count: ids.length };
};

const inventorySummary = async ({ start, end }) => {
  const [levels, status, lowItems, consumption, trend, movementTypes] = await Promise.all([
    InventoryItem.aggregate([{ $match: { isActive: true } }, { $group: { _id: { category: "$category", unit: "$unit" }, quantity: { $sum: { $toDouble: "$quantityOnHand" } }, items: { $sum: 1 } } }, { $sort: { quantity: 1 } }]),
    InventoryItem.aggregate([{ $match: { isActive: true } }, { $group: { _id: { $cond: [{ $lte: [{ $toDouble: "$quantityOnHand" }, 0] }, "OUT_OF_STOCK", { $cond: ["$lowStockActive", "LOW_STOCK", "HEALTHY"] }] }, count: { $sum: 1 } } }]),
    InventoryItem.find({ isActive: true, $or: [{ lowStockActive: true }, { quantityOnHand: 0 }] }).select("name sku category unit quantityOnHand reorderLevel lowStockActive").sort({ quantityOnHand: 1 }).limit(10).lean(),
    StockMovement.aggregate([{ $match: { movementType: "ISSUE", createdAt: { $gte: start, $lt: end } } }, { $lookup: { from: "inventoryitems", localField: "inventoryItem", foreignField: "_id", as: "item" } }, { $unwind: "$item" }, { $group: { _id: { item: "$item.name", category: "$item.category", unit: "$item.unit" }, quantity: { $sum: { $toDouble: "$quantity" } } } }, { $sort: { quantity: -1 } }, { $limit: 15 }]),
    StockMovement.aggregate([{ $match: { movementType: "ISSUE", createdAt: { $gte: start, $lt: end } } }, { $group: { _id: { $dateToString: { date: "$createdAt", format: "%Y-%m-%d", timezone: "UTC" } }, quantity: { $sum: { $toDouble: "$quantity" } }, movements: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    StockMovement.aggregate([{ $match: { createdAt: { $gte: start, $lt: end } } }, { $group: { _id: "$movementType", quantity: { $sum: { $toDouble: "$quantity" } }, movements: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  return { levels: levels.map((row) => ({ category: row._id.category, unit: row._id.unit, quantity: number(row.quantity), items: row.items })), status: status.map((row) => ({ status: row._id, count: row.count })), lowItems: lowItems.map((item) => ({ ...item, quantityOnHand: item.quantityOnHand?.toString?.(), reorderLevel: item.reorderLevel?.toString?.() })), consumption: consumption.map((row) => ({ name: row._id.item, category: row._id.category, unit: row._id.unit, quantity: number(row.quantity) })), trend: trend.map((row) => ({ date: row._id, quantity: number(row.quantity), movements: row.movements })), movementTypes: movementTypes.map((row) => ({ type: row._id, quantity: number(row.quantity), movements: row.movements })) };
};

export const getRevenueReport = async (actor, period) => { assertReportPermission(actor, ["folios:read", "payments:create"]); const range = reportPeriod(period); const [current, previous, openBalance] = await Promise.all([paymentSummary(range), paymentSummary({ start: range.previousStart, end: range.previousEnd }), outstanding()]); return { period: range, current, previous, outstanding: openBalance }; };
export const getInventoryReport = async (actor, period) => { assertReportPermission(actor, ["inventory:items:read", "inventory:movements:read"]); const range = reportPeriod(period); return { period: range, current: await inventorySummary(range) }; };
export const getReportsOverview = async (actor, period) => { assertReportPermission(actor, ["folios:read", "payments:create", "inventory:items:read", "inventory:movements:read"]); const canRevenue = hasActivePermission(actor, "folios:read") || hasActivePermission(actor, "payments:create"); const canInventory = hasActivePermission(actor, "inventory:items:read") || hasActivePermission(actor, "inventory:movements:read"); const [revenue, inventory] = await Promise.all([canRevenue ? getRevenueReport(actor, period) : null, canInventory ? getInventoryReport(actor, period) : null]); return { revenue, inventory }; };
