import mongoose from "mongoose";
import Reservation from "../models/Reservation.js";
import Room from "../models/Room.js";
import {
  acquireRoomBookingLock,
  expirePendingReservations,
  findOverlappingBlockingReservation,
} from "./reservation.service.js";
import { assertActivePermission } from "./permission.service.js";
import { emitGroupReservationStatusEvent, synchronizeGroupReservationStatus } from "./groupReservation.lifecycle.service.js";

export const confirmReservation = async ({ actor, reservationId }) => {
  assertActivePermission(actor, "reservations:confirm");
  const session = await mongoose.startSession();

  try {
    let confirmedReservationId;
    let holdExpired = false;
    let groupStatusChange = null;

    await session.withTransaction(async () => {
      /*
       * 1. Find the reservation inside the transaction.
       */
      const reservation = await Reservation.findById(reservationId)
        .session(session);

      if (!reservation) {
        const error = new Error("Reservation not found");
        error.statusCode = 404;
        throw error;
      }

      /* Only PENDING reservations can be confirmed. */
      if (reservation.status !== "PENDING") {
        const error = new Error(
          `Reservation cannot be confirmed from ${reservation.status} status`
        );

        error.statusCode = 409;
        throw error;
      }

      const room = await acquireRoomBookingLock(reservation.room, session);
      if (room.status === "OUT_OF_SERVICE" || room.maintenanceRequest) {
        const error = new Error("The assigned room is not available for reservation confirmation");
        error.statusCode = 409;
        throw error;
      }

      const now = new Date();
      const holdExpiry = reservation.holdExpiresAt?.getTime?.();
      if (!Number.isFinite(holdExpiry)) {
        const error = new Error("Reservation hold is missing or invalid and requires recovery");
        error.statusCode = 409;
        throw error;
      }

      if (holdExpiry <= now.getTime()) {
        reservation.status = "EXPIRED";
        await reservation.save({ session });
        holdExpired = true;
      } else {
        await expirePendingReservations({ roomId: reservation.room, now, session });
        const overlappingReservation = await findOverlappingBlockingReservation({
          roomId: reservation.room,
          checkInDate: reservation.checkInDate,
          checkOutDate: reservation.checkOutDate,
          now,
          excludeId: reservation._id,
          session,
        });
        if (overlappingReservation) {
          const error = new Error("Room is already reserved for the selected Dates");
          error.statusCode = 409;
          throw error;
        }

        // RESERVED represents a currently allocated room state. Keep an
        // existing operational state for future bookings, and only preserve
        // the legacy AVAILABLE -> RESERVED transition when appropriate.
        if (room.status === "AVAILABLE") {
          const updatedRoom = await Room.findOneAndUpdate(
            { _id: room._id, bookingVersion: room.bookingVersion },
            { $set: { status: "RESERVED" } },
            { new: true, session },
          );
          if (!updatedRoom) {
            const error = new Error("The room changed during reservation confirmation");
            error.statusCode = 409;
            throw error;
          }
        }

        reservation.status = "CONFIRMED";
        await reservation.save({ session });
        if (reservation.groupReservation) {
          groupStatusChange = await synchronizeGroupReservationStatus({ groupId: reservation.groupReservation, session });
        }
        confirmedReservationId = reservation._id;
      }
    });

    if (holdExpired) {
      const error = new Error("The reservation hold has expired");
      error.statusCode = 409;
      throw error;
    }

    /*
     * 5. Read the final document after the transaction.
     *
     * This keeps the transaction focused on writes
     * and gives the API a useful populated response.
     */
    if (groupStatusChange?.changed) emitGroupReservationStatusEvent({ groupId: groupStatusChange.group._id, status: groupStatusChange.group.status, actorId: actor.id });
    return await Reservation.findById(confirmedReservationId)
      .populate("customer")
      .populate("room");
  } finally {
    await session.endSession();
  }
};
