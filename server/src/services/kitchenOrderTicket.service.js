import mongoose from "mongoose";
import KitchenOrderTicket from "../models/KitchenOrderTicket.js";
import FoodOrder from "../models/FoodOrder.js";
import { generateKotNumber } from "./sequence.service.js";
import FoodOrderItem from "../models/FoodOrderItem.js";
import {
  emitKotCancelled,
  emitKotReady,
  emitKotStarted,
} from "../realtime/kitchen.events.js";
import { assertActivePermission, hasActivePermission } from "./permission.service.js";
import RestaurantTableWaiterAssignment from "../models/RestaurantTableWaiterAssignment.js";
import { createNotification } from "./notification.service.js";
import { consumeRecipeIngredients, releaseRecipeIngredients } from "./restaurantInventory.service.js";
import { recordAuditEvent } from "./auditLog.service.js";
import { queueKotReadySms, resolveActiveWaiterAssignment } from "./sms.service.js";
import logger from "../config/logger.js";
const invalidTransition = (from, to) => {
  const error = new Error(
    `Invalid KOT status transition from ${from} to ${to}`,
  );

  error.statusCode = 409;

  return error;
};

export const createKitchenOrderTicket = async ({
  foodOrderId,
  dbSession = null,
}) => {
  const foodOrder = await FoodOrder.findById(foodOrderId).session(dbSession);

  if (!foodOrder) {
    const error = new Error("Food order not found");
    error.statusCode = 404;
    throw error;
  }

  if (foodOrder.status === "CANCELLED") {
    const error = new Error("Cannot create KOT for a cancelled food order");

    error.statusCode = 409;
    throw error;
  }

  const existingKot = await KitchenOrderTicket.findOne({
    foodOrder: foodOrder._id,
  }).session(dbSession);

  if (existingKot) {
    const error = new Error(
      "Kitchen order ticket already exists for this food order",
    );

    error.statusCode = 409;
    throw error;
  }

  const kotNumber = await generateKotNumber(dbSession);

  const [kot] = await KitchenOrderTicket.create(
    [
      {
        kotNumber,
        foodOrder: foodOrder._id,
        table: foodOrder.table,
        status: "PENDING",
      },
    ],
    {
      session: dbSession,
    },
  );

  return kot;
};

export const getKitchenOrderTickets = async ({ status = null, actor } = {}) => {
  if (!hasActivePermission(actor, "kitchen:kots:read") && !hasActivePermission(actor, "restaurant:waiter:serve") && !hasActivePermission(actor, "restaurant:manage")) {
    const error = new Error("You do not have permission to view kitchen orders"); error.statusCode = 403; throw error;
  }
  const filter = {};

  if (status) {
    filter.status = status;
  }

  if (hasActivePermission(actor, "restaurant:waiter:serve") && !hasActivePermission(actor, "restaurant:manage")) {
    const assignments = await RestaurantTableWaiterAssignment.find({ waiter: actor.id || actor._id, active: true }).select("table").lean();
    filter.table = { $in: assignments.map((assignment) => assignment.table) };
  }

  const tickets = await KitchenOrderTicket.find(filter)
    .populate("foodOrder", "orderNumber totalAmount customerNotes status")
    .populate("table", "tableNumber")
    .sort({ createdAt: 1 })
    .lean();
  const orderIds = tickets.map((ticket) => ticket.foodOrder?._id).filter(Boolean);
  const items = await FoodOrderItem.find({ order: { $in: orderIds } }).lean();
  return tickets.map((ticket) => ({ ...ticket, items: items.filter((item) => String(item.order) === String(ticket.foodOrder._id)) }));
};

export const getKitchenOrderTicketById = async (kotId, actor = null) => {
  if (actor && !hasActivePermission(actor, "kitchen:kots:read") && !hasActivePermission(actor, "restaurant:waiter:serve") && !hasActivePermission(actor, "restaurant:manage")) {
    const error = new Error("You do not have permission to view kitchen orders"); error.statusCode = 403; throw error;
  }
  const kot = await KitchenOrderTicket.findById(kotId)
    .populate("foodOrder", "orderNumber totalAmount customerNotes status")
    .populate("table", "tableNumber")
    .lean();

  if (!kot) {
    const error = new Error("Kitchen order ticket not found");
    error.statusCode = 404;
    throw error;
  }

  const items = await FoodOrderItem.find({
    order: kot.foodOrder._id,
  }).lean();

  return {
    ...kot,
    items,
  };
};
const transitionKotStatus = async ({ kotId, nextStatus, actor, permission, cancellationReason = null, requestId = null }) => {
  assertActivePermission(actor, permission);
  const userId = actor.id || actor._id;
  const session = await mongoose.startSession();
  let updatedId;
  try {
    await session.withTransaction(async () => {
      const kot = await KitchenOrderTicket.findById(kotId).session(session);
      if (!kot) {
        const error = new Error("Kitchen order ticket not found");
        error.statusCode = 404;
        throw error;
      }

  const currentStatus = kot.status === "COOKING" ? "PREPARING" : kot.status;

      if (nextStatus === "CANCELLED" && currentStatus === "PREPARING" && !hasActivePermission(actor, "restaurant:manage")) {
        const error = new Error("Preparing orders require restaurant manager authorization to cancel");
        error.statusCode = 403;
        throw error;
      }

      if (nextStatus === "CANCELLED" && !cancellationReason) {
        const error = new Error("A cancellation reason is required");
        error.statusCode = 400;
        throw error;
      }

  const allowedTransitions = {
    PENDING: ["PREPARING", "COOKING", "CANCELLED"],
    PREPARING: ["READY", "CANCELLED"],
    COOKING: ["READY", "CANCELLED"],
    READY: ["SERVED"],
    SERVED: [],
    CANCELLED: [],
  };

      if (!allowedTransitions[currentStatus] || !allowedTransitions[currentStatus].includes(nextStatus)) {
        throw invalidTransition(currentStatus, nextStatus);
      }

  kot.status = nextStatus;

  if (nextStatus === "COOKING" || nextStatus === "PREPARING") {
    kot.startedAt = new Date();
    kot.startedBy = userId;
  }

  if (nextStatus === "READY") {
    kot.readyAt = new Date();
    kot.completedBy = userId;
  }

  if (nextStatus === "SERVED") {
    kot.servedAt = new Date();
    kot.servedBy = userId;
  }

  if (nextStatus === "CANCELLED") {
    kot.cancelledAt = new Date();
    kot.cancelledBy = userId;
    kot.cancellationReason = cancellationReason;
  }

      await kot.save({ session });
      const orderStatus = nextStatus === "PREPARING" || nextStatus === "COOKING" ? "PREPARING" : nextStatus === "READY" ? "READY" : nextStatus === "SERVED" ? "COMPLETED" : nextStatus;
      await FoodOrder.updateOne({ _id: kot.foodOrder }, { $set: { status: orderStatus } }, { session });
      if (nextStatus === "READY") await consumeRecipeIngredients({ orderId: kot.foodOrder, actorId: userId, session });
      if (nextStatus === "CANCELLED") await releaseRecipeIngredients({ orderId: kot.foodOrder, session });
      if (nextStatus === "CANCELLED") await recordAuditEvent({ actor: userId, actorRole: actor.roleRef?.name || actor.role, action: "KITCHEN_KOT_CANCELLED", resourceType: "KitchenOrderTicket", resourceId: kot._id, requestId, details: { reason: cancellationReason, previousStatus: currentStatus }, session });
      updatedId = kot._id;
    });
  } finally {
    await session.endSession();
  }
  const updatedKot = await getKitchenOrderTicketById(updatedId);

  if (nextStatus === "COOKING" || nextStatus === "PREPARING") {
    emitKotStarted(updatedKot);
  }

  if (nextStatus === "READY") {
    emitKotReady(updatedKot);
    try {
      const assignment = await resolveActiveWaiterAssignment(updatedKot.table._id || updatedKot.table);
      const notification = assignment
        ? await createNotification({ recipient: assignment.waiter, type: "RESTAURANT_KOT_READY", title: "Order ready", message: `Order ${updatedKot.kotNumber} for Table ${updatedKot.table.tableNumber} is ready for service.`, resourceType: "KitchenOrderTicket", resourceId: updatedKot._id, eventId: `kot-ready:${updatedKot._id}`, deduplicationKey: `kot-ready:${updatedKot._id}` })
        : null;
      await queueKotReadySms({ notification, kot: updatedKot, assignment });
    } catch (error) {
      // READY is authoritative; notification and SMS delivery must not undo it.
      logger.error({ err: error, kotId: updatedKot._id }, "Unable to queue KOT READY notifications");
    }
  }

  if (nextStatus === "CANCELLED") {
    emitKotCancelled(updatedKot);
  }
  return updatedKot;
};
export const startCooking = async (kotId, userId) => {
  return transitionKotStatus({
    kotId,
    nextStatus: "COOKING",
    actor: userId,
    permission: "kitchen:kots:transition",
  });
};

export const startPreparing = async (kotId, userId) => transitionKotStatus({ kotId, nextStatus: "PREPARING", actor: userId, permission: "kitchen:kots:transition" });

export const markKotReady = async (kotId, userId) => {
  return transitionKotStatus({
    kotId,
    nextStatus: "READY",
    actor: userId,
    permission: "kitchen:kots:transition",
  });
};

export const markKotServed = async (kotId, userId) => {
  const permission = hasActivePermission(userId, "restaurant:waiter:serve") ? "restaurant:waiter:serve" : "restaurant:manage";
  return transitionKotStatus({ kotId, nextStatus: "SERVED", actor: userId, permission });
};

export const cancelKot = async (kotId, userId, cancellationReason, requestId = null) => {
  return transitionKotStatus({
    kotId,
    nextStatus: "CANCELLED",
    actor: userId,
    permission: "kitchen:kots:cancel",
    cancellationReason,
    requestId,
  });
};
