import Folio from "../models/Folio.js";
import FolioItem from "../models/FolioItem.js";
import InventoryItem from "../models/InventoryItem.js";
import Payment from "../models/Payment.js";
import StockMovement from "../models/StockMovement.js";
import ReviewAnalysis from "../models/ReviewAnalysis.js";
import Review from "../models/Review.js";
import { assertActivePermission, hasActivePermission } from "./permission.service.js";

const DAY = 86400000;
const validPeriods = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];
const validAnalysisStatuses = ["QUEUED", "PROCESSING", "COMPLETED", "FAILED"];
const validSourceTypes = ["HOTEL", "RESTAURANT"];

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

const queryError = (message) => Object.assign(new Error(message), { statusCode: 400 });
const parseDate = (value, field) => {
  if (value === undefined || value === null || value === "") return null;
  const text = String(value).trim();
  const date = new Date(text);
  if (!text || Number.isNaN(date.getTime())) throw queryError(`${field} must be a valid ISO date`);
  return { date, dateOnly: /^\d{4}-\d{2}-\d{2}$/.test(text) };
};

const sentimentRange = (query = {}) => {
  const period = String(query.period || "DAILY").toUpperCase();
  if (!validPeriods.includes(period)) throw queryError("period must be DAILY, WEEKLY, MONTHLY, or YEARLY");
  const start = parseDate(query.startDate, "startDate");
  const end = parseDate(query.endDate, "endDate");
  if (!start && !end) return reportPeriod(period);

  const startDate = start?.date || new Date(0);
  const endDate = end ? new Date(end.date) : new Date();
  if (end?.dateOnly) endDate.setUTCDate(endDate.getUTCDate() + 1);
  if (startDate >= endDate) throw queryError("startDate must be before endDate");
  return { key: period, start: startDate, end: endDate, timeZone: "UTC" };
};

const sentimentBucket = (period) => {
  if (period === "YEARLY") return { unit: "month", format: "%Y-%m" };
  if (period === "MONTHLY") return { unit: "day", format: "%Y-%m-%d" };
  if (period === "WEEKLY") return { unit: "day", format: "%Y-%m-%d" };
  return { unit: "day", format: "%Y-%m-%d" };
};

export const getSentimentReport = async (actor, query = {}) => {
  assertActivePermission(actor, "reports:sentiment:read");
  const range = sentimentRange(query);
  const sourceType = query.sourceType ? String(query.sourceType).toUpperCase() : null;
  const status = query.status ? String(query.status).toUpperCase() : null;
  if (sourceType && !validSourceTypes.includes(sourceType)) throw queryError("sourceType must be HOTEL or RESTAURANT");
  if (status && !validAnalysisStatuses.includes(status)) throw queryError("status is invalid");

  const page = Number(query.page || 1);
  const limit = Number(query.limit || 10);
  if (!Number.isInteger(page) || page < 1) throw queryError("page must be a positive integer");
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw queryError("limit must be an integer from 1 to 50");

  const analysisMatch = { ...(status ? { status } : {}) };
  const reviewMatch = { "reviewMeta.createdAt": { $gte: range.start, $lt: range.end }, ...(sourceType ? { "reviewMeta.targetType": sourceType } : {}) };
  const bucket = sentimentBucket(range.key);
  const pipeline = [
    { $match: analysisMatch },
    { $lookup: { from: "reviews", localField: "review", foreignField: "_id", as: "reviewMeta", pipeline: [{ $project: { targetType: 1, createdAt: 1 } }] } },
    { $unwind: "$reviewMeta" },
    { $match: reviewMatch },
    { $facet: {
      overview: [{ $group: { _id: null, total: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] } }, positive: { $sum: { $cond: [{ $eq: ["$sentiment", "POSITIVE"] }, 1, 0] } }, negative: { $sum: { $cond: [{ $eq: ["$sentiment", "NEGATIVE"] }, 1, 0] } }, queued: { $sum: { $cond: [{ $eq: ["$status", "QUEUED"] }, 1, 0] } }, processing: { $sum: { $cond: [{ $eq: ["$status", "PROCESSING"] }, 1, 0] } }, failed: { $sum: { $cond: [{ $eq: ["$status", "FAILED"] }, 1, 0] } } } }],
      trend: [{ $match: { status: "COMPLETED", sentiment: { $in: ["POSITIVE", "NEGATIVE"] } } }, { $group: { _id: { $dateToString: { date: "$reviewMeta.createdAt", format: bucket.format, timezone: "UTC" } }, positive: { $sum: { $cond: [{ $eq: ["$sentiment", "POSITIVE"] }, 1, 0] } }, negative: { $sum: { $cond: [{ $eq: ["$sentiment", "NEGATIVE"] }, 1, 0] } } } }, { $sort: { _id: 1 } }],
      source: [{ $group: { _id: "$reviewMeta.targetType", total: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] } }, positive: { $sum: { $cond: [{ $eq: ["$sentiment", "POSITIVE"] }, 1, 0] } }, negative: { $sum: { $cond: [{ $eq: ["$sentiment", "NEGATIVE"] }, 1, 0] } } } }, { $sort: { _id: 1 } }],
      records: [{ $sort: { "reviewMeta.createdAt": -1, _id: -1 } }, { $skip: (page - 1) * limit }, { $limit: limit }, { $project: { _id: 0, reviewDate: "$reviewMeta.createdAt", sourceType: "$reviewMeta.targetType", status: 1, sentiment: 1, confidence: 1, positiveProbability: 1, negativeProbability: 1 } }],
      totalRecords: [{ $count: "count" }],
    } },
  ];
  const [result] = await ReviewAnalysis.aggregate(pipeline);
  const reviewMatchForTotals = { createdAt: { $gte: range.start, $lt: range.end }, ...(sourceType ? { targetType: sourceType } : {}) };
  const [reviewTotal, reviewBySource, reviewVolume] = await Promise.all([
    Review.countDocuments(reviewMatchForTotals),
    Review.aggregate([
      { $match: reviewMatchForTotals },
      { $group: { _id: "$targetType", total: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Review.aggregate([
      { $match: reviewMatchForTotals },
      { $group: { _id: { $dateToString: { date: "$createdAt", format: bucket.format, timezone: "UTC" } }, total: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const summary = result.overview[0] || { total: 0, completed: 0, positive: 0, negative: 0, queued: 0, processing: 0, failed: 0 };
  const percentage = summary.completed ? (value) => Number(((value / summary.completed) * 100).toFixed(2)) : () => 0;
  const total = result.totalRecords[0]?.count || 0;
  return {
    period: { key: range.key, start: range.start, end: range.end, timeZone: "UTC", explicitDatesTakePrecedence: Boolean(query.startDate || query.endDate) },
    overview: { total: summary.total, completed: summary.completed, positive: summary.positive, negative: summary.negative, positivePercentage: percentage(summary.positive), negativePercentage: percentage(summary.negative), queued: summary.queued, processing: summary.processing, failed: summary.failed },
    reviewTotals: {
      total: reviewTotal,
      bySource: ["HOTEL", "RESTAURANT"].map((source) => ({ sourceType: source, total: reviewBySource.find((row) => row._id === source)?.total || 0 })),
    },
    trend: result.trend.map((row) => ({ date: row._id, positive: row.positive, negative: row.negative })),
    reviewVolumeTrend: reviewVolume.map((row) => ({ date: row._id, total: row.total })),
    sourceBreakdown: ["HOTEL", "RESTAURANT"].map((source) => {
      const row = result.source.find((item) => item._id === source);
      return { sourceType: source, total: row?.total || 0, completed: row?.completed || 0, positive: row?.positive || 0, negative: row?.negative || 0 };
    }),
    records: result.records,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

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
    InventoryItem.aggregate([{ $match: { isActive: true } }, { $set: { quantityNumeric: { $convert: { input: "$quantityOnHand", to: "double", onError: null, onNull: null } }, reorderNumeric: { $convert: { input: "$reorderLevel", to: "double", onError: null, onNull: null } } } }, { $group: { _id: { $switch: { branches: [{ case: { $lte: ["$quantityNumeric", 0] }, then: "OUT_OF_STOCK" }, { case: { $and: [{ $gt: ["$quantityNumeric", 0] }, { $ne: ["$reorderNumeric", null] }, { $lte: ["$quantityNumeric", "$reorderNumeric"] }] }, then: "LOW_STOCK" }], default: "HEALTHY" } }, count: { $sum: 1 } } }]),
    InventoryItem.aggregate([{ $match: { isActive: true } }, { $set: { quantityNumeric: { $convert: { input: "$quantityOnHand", to: "double", onError: null, onNull: null } }, reorderNumeric: { $convert: { input: "$reorderLevel", to: "double", onError: null, onNull: null } } } }, { $match: { $expr: { $or: [{ $lte: ["$quantityNumeric", 0] }, { $and: [{ $gt: ["$quantityNumeric", 0] }, { $ne: ["$reorderNumeric", null] }, { $lte: ["$quantityNumeric", "$reorderNumeric"] }] }] } } }, { $set: { alertClassification: { $cond: [{ $lte: ["$quantityNumeric", 0] }, "OUT_OF_STOCK", "LOW_STOCK"] } } }, { $sort: { quantityNumeric: 1, name: 1 } }, { $project: { _id: 1, name: 1, sku: 1, category: 1, unit: 1, quantityOnHand: 1, reorderLevel: 1, alertClassification: 1 } }]),
    StockMovement.aggregate([{ $match: { movementType: "ISSUE", createdAt: { $gte: start, $lt: end } } }, { $lookup: { from: "inventoryitems", localField: "inventoryItem", foreignField: "_id", as: "item" } }, { $unwind: "$item" }, { $group: { _id: { item: "$item.name", category: "$item.category", unit: "$item.unit" }, quantity: { $sum: { $toDouble: "$quantity" } } } }, { $sort: { quantity: -1 } }, { $limit: 15 }]),
    StockMovement.aggregate([{ $match: { movementType: "ISSUE", createdAt: { $gte: start, $lt: end } } }, { $group: { _id: { $dateToString: { date: "$createdAt", format: "%Y-%m-%d", timezone: "UTC" } }, quantity: { $sum: { $toDouble: "$quantity" } }, movements: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    StockMovement.aggregate([{ $match: { createdAt: { $gte: start, $lt: end } } }, { $group: { _id: "$movementType", quantity: { $sum: { $toDouble: "$quantity" } }, movements: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  return { levels: levels.map((row) => ({ category: row._id.category, unit: row._id.unit, quantity: number(row.quantity), items: row.items })), status: status.map((row) => ({ status: row._id, count: row.count })), lowItems: lowItems.map((item) => ({ ...item, quantityOnHand: item.quantityOnHand?.toString?.(), reorderLevel: item.reorderLevel?.toString?.() })), consumption: consumption.map((row) => ({ name: row._id.item, category: row._id.category, unit: row._id.unit, quantity: number(row.quantity) })), trend: trend.map((row) => ({ date: row._id, quantity: number(row.quantity), movements: row.movements })), movementTypes: movementTypes.map((row) => ({ type: row._id, quantity: number(row.quantity), movements: row.movements })) };
};

export const getRevenueReport = async (actor, period) => { assertReportPermission(actor, ["folios:read", "payments:create"]); const range = reportPeriod(period); const [current, previous, openBalance] = await Promise.all([paymentSummary(range), paymentSummary({ start: range.previousStart, end: range.previousEnd }), outstanding()]); return { period: range, current, previous, outstanding: openBalance }; };
export const getInventoryReport = async (actor, period) => { assertReportPermission(actor, ["inventory:items:read", "inventory:movements:read"]); const range = reportPeriod(period); return { period: range, current: await inventorySummary(range) }; };
export const getReportsOverview = async (actor, period) => { assertReportPermission(actor, ["folios:read", "payments:create", "inventory:items:read", "inventory:movements:read"]); const canRevenue = hasActivePermission(actor, "folios:read") || hasActivePermission(actor, "payments:create"); const canInventory = hasActivePermission(actor, "inventory:items:read") || hasActivePermission(actor, "inventory:movements:read"); const [revenue, inventory] = await Promise.all([canRevenue ? getRevenueReport(actor, period) : null, canInventory ? getInventoryReport(actor, period) : null]); return { revenue, inventory }; };
