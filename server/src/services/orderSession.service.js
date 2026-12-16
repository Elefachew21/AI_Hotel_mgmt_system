import crypto from "crypto";
import RestaurantTable from "../models/RestaurantTable.js";
import OrderSession from "../models/OrderSession.js";
import { getTableForReservationToken } from "./restaurantTableReservation.service.js";

const SESSION_DURATION_MINUTES = 60;

const generateSessionToken = () => {
  return crypto.randomBytes(32).toString("hex");
};

export const createOrderSession = async (context, idempotency = null) => {
  if (idempotency?.keyHash) {
    const existing = await OrderSession.findOne({
      idempotencyScope: idempotency.scope,
      idempotencyKeyHash: idempotency.keyHash,
    })
      .populate("table", "tableNumber")
      .lean();
    if (existing) {
      return {
        sessionToken: existing.sessionToken,
        expiresAt: existing.expiresAt,
        table: {
          id: existing.table?._id ?? existing.table,
          tableNumber: existing.table?.tableNumber,
        },
      };
    }
  }
  const reservation = context?.reservationToken ? await getTableForReservationToken(context.reservationToken) : null;
  const table = reservation?.table || await RestaurantTable.findOne({ publicToken: context?.tableToken || context, isActive: true, status: { $ne: "OUT_OF_SERVICE" } });

  if (!table) {
    const error = new Error("Restaurant table not found");
    error.statusCode = 404;
    throw error;
  }

  const activeSession = await OrderSession.findOne({ table: table._id, status: "ACTIVE", expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  if (activeSession) {
    return { sessionToken: activeSession.sessionToken, expiresAt: activeSession.expiresAt, table: { id: table._id, tableNumber: table.tableNumber } };
  }

  const expiresAt = new Date(
    Date.now() + SESSION_DURATION_MINUTES * 60 * 1000
  );

  let session;
  try {
    session = await OrderSession.create({
      sessionToken: generateSessionToken(),
      table: table._id,
      status: "ACTIVE",
      expiresAt,
      idempotencyScope: idempotency?.scope ?? null,
      idempotencyKeyHash: idempotency?.keyHash ?? null,
      idempotencyRequestHash: idempotency?.requestHash ?? null,
    });
  } catch (error) {
    if (error?.code === 11000 && idempotency?.keyHash) {
      session = await OrderSession.findOne({
        idempotencyScope: idempotency.scope,
        idempotencyKeyHash: idempotency.keyHash,
      });
    }
    if (!session) throw error;
  }

  return {
    sessionToken: session.sessionToken,
    expiresAt: session.expiresAt,
    table: {
      id: table._id,
      tableNumber: table.tableNumber
    }
  };
};

export const getActiveOrderSession = async (sessionToken) => {
  const session = await OrderSession.findOne({
    sessionToken,
    status: "ACTIVE",
    expiresAt: { $gt: new Date() }
  })
    .populate("table", "tableNumber status isActive")
    .lean();

  if (!session) {
    const error = new Error("Order session is invalid or expired");
    error.statusCode = 401;
    throw error;
  }

  if (
    !session.table ||
    !session.table.isActive ||
    session.table.status === "OUT_OF_SERVICE"
  ) {
    const error = new Error("Restaurant table is unavailable");
    error.statusCode = 409;
    throw error;
  }

  return session;
};
