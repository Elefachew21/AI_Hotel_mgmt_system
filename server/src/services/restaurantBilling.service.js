import mongoose from "mongoose";
import FoodOrder from "../models/FoodOrder.js";
import OrderSession from "../models/OrderSession.js";
import KitchenOrderTicket from "../models/KitchenOrderTicket.js";
import Reservation from "../models/Reservation.js";
import Folio from "../models/Folio.js";
import FolioItem from "../models/FolioItem.js";
import { recordAuditEvent } from "./auditLog.service.js";
import { assertActivePermission } from "./permission.service.js";
import { resolveChargeFolio } from "./folio.routing.service.js";

const error = (message, statusCode) => Object.assign(new Error(message), { statusCode });

export const chargeRestaurantOrderToFolio = async ({
  actor,
  orderId,
  reservationId,
  requestId = null,
}) => {
  assertActivePermission(actor, "payments:create");
  const session = await mongoose.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      const order = await FoodOrder.findById(orderId).session(session);
      if (!order) throw error("Food order not found", 404);

      const reservation = await Reservation.findById(reservationId).session(session);
      if (!reservation) throw error("Reservation not found", 404);
      if (reservation.status !== "CHECKED_IN") {
        throw error("Restaurant charges require a checked-in reservation", 409);
      }

      const routing = await resolveChargeFolio({ reservation, session });
      const { folio } = routing;

      if (order.folio) {
        if (order.folio.toString() !== folio._id.toString()) {
          throw error("Food order is already charged to another folio", 409);
        }
        const existingItem = await FolioItem.findOne({
          folio: folio._id,
          sourceType: "RESTAURANT_ORDER",
          sourceId: order._id,
        }).session(session);
        if (!existingItem) throw error("Food order billing record is inconsistent", 409);
        result = { order, folio, folioItem: existingItem };
        return;
      }

      if (order.status === "CANCELLED") {
        throw error("Cancelled food orders cannot be charged", 409);
      }

      const orderSession = await OrderSession.findById(order.session).session(session);
      if (!orderSession || orderSession.table.toString() !== order.table.toString()) {
        throw error("Food order table relationship is invalid", 409);
      }

      const kot = await KitchenOrderTicket.findOne({ foodOrder: order._id }).session(session);
      if (!kot || kot.table.toString() !== order.table.toString()) {
        throw error("Food order kitchen relationship is invalid", 409);
      }
      if (kot.status === "CANCELLED") {
        throw error("Cancelled kitchen orders cannot be charged", 409);
      }
      if (kot.status !== "READY") {
        throw error("Food order is not ready for billing", 409);
      }

      const expectedSequence = Number.isInteger(folio.paymentSequence)
        ? folio.paymentSequence
        : 0;
      const lockedFolio = await Folio.findOneAndUpdate(
        {
          _id: folio._id,
          status: "OPEN",
          $or: [
            { paymentSequence: expectedSequence },
            { paymentSequence: { $exists: false } },
          ],
        },
        { $inc: { paymentSequence: 1 } },
        { new: true, session },
      );
      if (!lockedFolio) throw error("The folio changed; retry the restaurant charge", 409);

      const [folioItem] = await FolioItem.create([
        {
          folio: folio._id,
          type: "FOOD",
          description: `Restaurant order ${order.orderNumber}`,
          quantity: 1,
          unitPrice: order.totalAmount,
          total: order.totalAmount,
          sourceType: "RESTAURANT_ORDER",
          sourceId: order._id,
          originReservation: reservation._id,
          createdBy: actor.id,
        },
      ], { session });

      const linked = await FoodOrder.updateOne(
        { _id: order._id, folio: null },
        { $set: { folio: folio._id } },
        { session },
      );
      if (linked.modifiedCount !== 1) {
        throw error("Food order was charged concurrently; retry the request", 409);
      }

      await recordAuditEvent({
        actor: actor.id,
        actorRole: actor.roleRef?.name || actor.role,
        action: "RESTAURANT_ORDER_CHARGED_TO_FOLIO",
        resourceType: "FoodOrder",
        resourceId: order._id,
        requestId,
        details: {
          orderNumber: order.orderNumber,
          reservationId: reservation._id,
          folioId: folio._id,
          total: order.totalAmount,
        },
        session,
      });

      result = { order: { ...order.toObject(), folio: folio._id }, folio: lockedFolio, folioItem };
    });

    return result;
  } finally {
    await session.endSession();
  }
};
