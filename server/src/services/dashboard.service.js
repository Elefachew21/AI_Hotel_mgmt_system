import Reservation from "../models/Reservation.js";
import Room from "../models/Room.js";
import Folio from "../models/Folio.js";
import FolioItem from "../models/FolioItem.js";
import Payment from "../models/Payment.js";
import HousekeepingTask from "../models/HousekeepingTask.js";
import KitchenOrderTicket from "../models/KitchenOrderTicket.js";
import FoodOrder from "../models/FoodOrder.js";
import InventoryItem from "../models/InventoryItem.js";
import Review from "../models/Review.js";
import Inquiry from "../models/Inquiry.js";
import MaintenanceRequest from "../models/MaintenanceRequest.js";
import { hasActivePermission } from "./permission.service.js";

const dashboardPermissions = ["reservations:read", "rooms:read", "folios:read", "maintenance:read", "housekeeping:start", "housekeeping:complete", "kitchen:kots:read", "restaurant:waiter:serve", "inventory:items:read", "inventory:low-stock:read", "payments:create", "reviews:moderate", "inquiries:read"];
const activeReservationStatuses = { $nin: ["CANCELLED", "EXPIRED"] };

const periodRange = (period = "TODAY") => {
  const now = new Date();
  const year = now.getUTCFullYear(); const month = now.getUTCMonth(); const day = now.getUTCDate();
  const normalized = String(period || "TODAY").toUpperCase();
  let start;
  if (normalized === "WEEK") { const current = new Date(Date.UTC(year, month, day)); start = new Date(current); start.setUTCDate(start.getUTCDate() - ((current.getUTCDay() + 6) % 7)); }
  else if (normalized === "MONTH") start = new Date(Date.UTC(year, month, 1));
  else if (normalized === "QUARTER") start = new Date(Date.UTC(year, Math.floor(month / 3) * 3, 1));
  else if (normalized === "SEMI_ANNUAL") start = new Date(Date.UTC(year, month < 6 ? 0 : 6, 1));
  else if (normalized === "YEAR") start = new Date(Date.UTC(year, 0, 1));
  else { start = new Date(Date.UTC(year, month, day)); }
  let end;
  if (normalized === "WEEK") end = new Date(start.getTime() + 7 * 86400000);
  else if (normalized === "MONTH") end = new Date(Date.UTC(year, month + 1, 1));
  else if (normalized === "QUARTER") end = new Date(Date.UTC(year, Math.floor(month / 3) * 3 + 3, 1));
  else if (normalized === "SEMI_ANNUAL") end = new Date(Date.UTC(year, month < 6 ? 6 : 12, 1));
  else if (normalized === "YEAR") end = new Date(Date.UTC(year + 1, 0, 1));
  else end = new Date(start.getTime() + 86400000);
  return { start, end, key: ["TODAY", "WEEK", "MONTH", "QUARTER", "SEMI_ANNUAL", "YEAR"].includes(normalized) ? normalized : "TODAY", timeZone: "UTC" };
};

const assertDashboardAccess = (actor) => {
  if (!dashboardPermissions.some((permission) => hasActivePermission(actor, permission))) {
    const error = new Error("You do not have permission to view dashboard information");
    error.statusCode = 403;
    throw error;
  }
};

const getFinancialSummary = async ({ start, end }) => {
  const openFolios = await Folio.find({ status: "OPEN" }).select("_id").lean();
  const folioIds = openFolios.map((folio) => folio._id);
  const [payments, charges, openPayments] = await Promise.all([
    Payment.aggregate([
      { $match: { status: "COMPLETED", paidAt: { $gte: start, $lt: end } } },
      { $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    folioIds.length ? FolioItem.aggregate([
      { $match: { folio: { $in: folioIds } } },
      { $group: { _id: "$folio", amount: { $sum: "$total" } } },
    ]) : [],
    folioIds.length ? Payment.aggregate([
      { $match: { folio: { $in: folioIds }, status: "COMPLETED" } },
      { $group: { _id: "$folio", amount: { $sum: "$amount" } } },
    ]) : [],
  ]);
  const paidByFolio = new Map(openPayments.map((item) => [String(item._id), item.amount]));
  const outstandingBalance = charges.reduce((total, charge) => Math.max(total + Math.max(charge.amount - (paidByFolio.get(String(charge._id)) || 0), 0), 0), 0);
  return {
    period: { start, end, timeZone: "UTC" },
    completedPayments: { amount: payments[0]?.amount || 0, count: payments[0]?.count || 0 },
    outstandingOpenFolios: { amount: outstandingBalance, count: openFolios.length },
  };
};

export const getDashboardSummary = async (actor, { period = "TODAY" } = {}) => {
  assertDashboardAccess(actor);
  const range = periodRange(period); const { start, end } = range;
  const canReadReservations = hasActivePermission(actor, "reservations:read");
  const canReadRooms = hasActivePermission(actor, "rooms:read");
  const canReadFinance = hasActivePermission(actor, "folios:read");
  const canReadHousekeeping = hasActivePermission(actor, "housekeeping:read-all") || hasActivePermission(actor, "housekeeping:start") || hasActivePermission(actor, "housekeeping:complete");
  const canReadMaintenance = hasActivePermission(actor, "maintenance:read");
  const canReadKitchen = hasActivePermission(actor, "kitchen:kots:read");
  const canReadRestaurant = hasActivePermission(actor, "restaurant:manage") || hasActivePermission(actor, "restaurant:waiter:serve");
  const canReadInventory = hasActivePermission(actor, "inventory:items:read") || hasActivePermission(actor, "inventory:low-stock:read");
  const canReadReviews = hasActivePermission(actor, "reviews:moderate");
  const canReadInquiries = hasActivePermission(actor, "inquiries:read");
  const [reservations, rooms, finance, housekeeping, kitchen, restaurant, inventory, reviews, inquiries, maintenance] = await Promise.all([
    canReadReservations ? Promise.all([
      Reservation.countDocuments({ checkInDate: { $gte: start, $lt: end }, status: activeReservationStatuses }),
      Reservation.countDocuments({ status: "CONFIRMED", checkInDate: { $gte: start } }),
      Reservation.countDocuments({ status: "CHECKED_IN" }),
      Reservation.countDocuments({ status: "PENDING" }),
      Reservation.countDocuments({ checkOutDate: { $gte: start, $lt: end }, status: activeReservationStatuses }),
    ]).then(([arrivalsToday, upcomingConfirmed, checkedIn, pending, departuresToday]) => ({ arrivalsToday, upcomingConfirmed, checkedIn, pending, departuresToday })) : null,
    canReadRooms ? Promise.all([
      Room.countDocuments({ isActive: true }),
      Room.countDocuments({ isActive: true, status: "AVAILABLE" }),
      Room.countDocuments({ isActive: true, status: "OCCUPIED" }),
      Room.countDocuments({ isActive: true, status: { $in: ["DIRTY", "CLEANING", "OUT_OF_SERVICE"] } }),
    ]).then(([total, available, occupied, unavailable]) => ({ total, available, occupied, unavailable })) : null,
    canReadFinance ? getFinancialSummary({ start, end }) : null,
    canReadHousekeeping ? Promise.all(["PENDING", "IN_PROGRESS", "COMPLETED"].map((status) => HousekeepingTask.countDocuments({ status, ...(hasActivePermission(actor, "housekeeping:read-all") ? {} : { assignedStaff: actor.id || actor._id }) }))).then(async ([pending, inProgress, completed]) => ({ pending, inProgress, completed, overdue: await HousekeepingTask.countDocuments({ status: { $in: ["PENDING", "IN_PROGRESS"] }, createdAt: { $lt: new Date(Date.now() - 86400000) }, ...(hasActivePermission(actor, "housekeeping:read-all") ? {} : { assignedStaff: actor.id || actor._id }) }) })) : null,
    canReadKitchen ? Promise.all(["PENDING", "PREPARING", "COOKING", "READY"].map((status) => KitchenOrderTicket.countDocuments({ status }))).then(([pending, preparing, cooking, ready]) => ({ pending, preparing, cooking, ready })) : null,
    canReadRestaurant ? Promise.all(["PENDING", "PREPARING", "READY", "COMPLETED"].map((status) => FoodOrder.countDocuments({ status, createdAt: { $gte: start, $lt: end } }))).then(([pending, preparing, ready, completed]) => ({ pending, preparing, ready, completed })) : null,
    canReadInventory ? Promise.all([InventoryItem.countDocuments({ isActive: true }), InventoryItem.countDocuments({ isActive: true, lowStockActive: true }), InventoryItem.countDocuments({ isActive: true, quantityOnHand: { $lte: 0 } })]).then(([tracked, lowStock, outOfStock]) => ({ tracked, lowStock, outOfStock })) : null,
    canReadReviews ? Promise.all([Review.countDocuments({ status: "PENDING" }), Review.countDocuments({ status: "APPROVED", createdAt: { $gte: start, $lt: end } })]).then(([pending, approvedInPeriod]) => ({ pending, approvedInPeriod })) : null,
    canReadInquiries ? Inquiry.countDocuments({ status: { $in: ["NEW", "IN_PROGRESS", "WAITING_FOR_GUEST"] } }).then((pending) => ({ pending })) : null,
    canReadMaintenance ? Promise.all(["REPORTED", "ASSIGNED", "IN_PROGRESS", "COMPLETED"].map((status) => MaintenanceRequest.countDocuments({ status }))).then(([reported, assigned, inProgress, completed]) => ({ reported, assigned, inProgress, completed })) : null,
  ]);
  return { generatedAt: new Date(), period: range, reservations, rooms, finance, housekeeping, kitchen, restaurant, inventory, reviews, inquiries, maintenance };
};
