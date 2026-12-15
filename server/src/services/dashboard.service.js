import Reservation from "../models/Reservation.js";
import Room from "../models/Room.js";
import Folio from "../models/Folio.js";
import FolioItem from "../models/FolioItem.js";
import Payment from "../models/Payment.js";
import { hasActivePermission } from "./permission.service.js";

const dashboardPermissions = ["reservations:read", "rooms:read", "folios:read", "maintenance:read", "users:read", "kitchen:kots:read"];
const activeReservationStatuses = { $nin: ["CANCELLED", "EXPIRED"] };

const utcDay = () => {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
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

export const getDashboardSummary = async (actor) => {
  assertDashboardAccess(actor);
  const { start, end } = utcDay();
  const canReadReservations = hasActivePermission(actor, "reservations:read");
  const canReadRooms = hasActivePermission(actor, "rooms:read");
  const canReadFinance = hasActivePermission(actor, "folios:read");
  const [reservations, rooms, finance] = await Promise.all([
    canReadReservations ? Promise.all([
      Reservation.countDocuments({ checkInDate: { $gte: start, $lt: end }, status: activeReservationStatuses }),
      Reservation.countDocuments({ status: "CONFIRMED", checkInDate: { $gte: start } }),
      Reservation.countDocuments({ status: "CHECKED_IN" }),
      Reservation.countDocuments({ status: "PENDING" }),
    ]).then(([arrivalsToday, upcomingConfirmed, checkedIn, pending]) => ({ arrivalsToday, upcomingConfirmed, checkedIn, pending })) : null,
    canReadRooms ? Promise.all([
      Room.countDocuments({ isActive: true }),
      Room.countDocuments({ isActive: true, status: "AVAILABLE" }),
      Room.countDocuments({ isActive: true, status: "OCCUPIED" }),
      Room.countDocuments({ isActive: true, status: { $in: ["DIRTY", "CLEANING", "OUT_OF_SERVICE"] } }),
    ]).then(([total, available, occupied, unavailable]) => ({ total, available, occupied, unavailable })) : null,
    canReadFinance ? getFinancialSummary({ start, end }) : null,
  ]);
  return { generatedAt: new Date(), reservations, rooms, finance };
};
