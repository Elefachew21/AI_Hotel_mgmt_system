import mongoose from "mongoose";
import Reservation from "../models/Reservation.js";
import Room from "../models/Room.js";
import Folio from "../models/Folio.js";
import GroupReservation from "../models/GroupReservation.js";
import HousekeepingTask from "../models/HousekeepingTask.js";
import { emitHousekeepingTaskCreated } from "../realtime/housekeeping.events.js";
import { createHousekeepingTask } from "./housekeeping.service.js";
import { assertActivePermission } from "./permission.service.js";
import { getFolioTotals, lockFolioForFinancialOperation } from "./folio.service.js";
import { emitGroupReservationStatusEvent, synchronizeGroupReservationStatus } from "./groupReservation.lifecycle.service.js";

const checkoutFolio = async ({ reservation, session }) => {
  if (reservation.billingMode === "MASTER") {
    if (!reservation.groupReservation) {
      const error = new Error("Reservation has no valid group Master Folio");
      error.statusCode = 409;
      throw error;
    }

    const group = await GroupReservation.findById(reservation.groupReservation).session(session);
    if (!group?.masterFolio) {
      const error = new Error("Group Master Folio is missing");
      error.statusCode = 409;
      throw error;
    }

    const folio = await Folio.findOne({
      _id: group.masterFolio,
      groupReservation: group._id,
      reservation: null,
    }).session(session);
    if (!folio) {
      const error = new Error("Group Master Folio ownership is invalid");
      error.statusCode = 409;
      throw error;
    }

    return { folio, allowClosed: false };
  }

  const folio = await Folio.findOne({
    reservation: reservation._id,
    groupReservation: null,
  }).session(session);
  if (!folio) {
    const error = new Error("Individual Folio not found for this reservation");
    error.statusCode = 409;
    throw error;
  }

  if (String(folio.reservation) !== String(reservation._id) || folio.groupReservation != null) {
    const error = new Error("Individual Folio ownership is invalid");
    error.statusCode = 409;
    throw error;
  }

  return { folio, allowClosed: true };
};

export const checkOutReservation = async ({ actor, reservationId }) => {
  assertActivePermission(actor, "reservations:check-out");
  const session = await mongoose.startSession();

  try {
    let checkedOutReservationId;
    let createdHousekeepingTaskId;
  let groupStatusChange = null;
   await session.withTransaction(async () => {
    const reservation = await Reservation.findById(reservationId)
        .session(session);

    if (!reservation) {
        const error = new Error("Reservation not found");
        error.statusCode = 404;
        throw error;
    }

    if (reservation.status !== "CHECKED_IN") {
        const error = new Error(
            `Reservation cannot be checked out from ${reservation.status} status`
        );

        error.statusCode = 409;
        throw error;
    }

    const { folio, allowClosed } = await checkoutFolio({ reservation, session });
    await lockFolioForFinancialOperation(folio, session, { allowClosed });
    const totals = await getFolioTotals(folio._id, session);
    if (totals.balanceDue > 0) {
      const error = new Error(`Cannot check out reservation. Outstanding balance is ${totals.balanceDue}`);
      error.statusCode = 409;
      throw error;
    }

    const updatedRoom = await Room.findOneAndUpdate(
        {
            _id: reservation.room,
            isActive: true,
            status: "OCCUPIED"
        },
        {
            $set: {
                status: "DIRTY"
            }
        },
        {
            new: true,
            session
        }
    );

    if (!updatedRoom) {
        const roomExists = await Room.exists({
            _id: reservation.room
        }).session(session);

        if (!roomExists) {
            const error = new Error(
                "The room assigned to this reservation was not found"
            );

            error.statusCode = 404;
            throw error;
        }

        const error = new Error(
            "The assigned room is not currently occupied"
        );

        error.statusCode = 409;
        throw error;
    }

    // Generate the human-readable housekeeping task number
   

    // Create the cleaning task using the room's
    // current housekeeper assignment.
    const housekeepingTask = await createHousekeepingTask(
        
            {
                                roomId: updatedRoom._id,
                assignedStaff: updatedRoom.assignedHousekeeper,
                sourceReservation: reservation._id,
            reason: "CHECKOUT",
                session
            }
    
    );

    reservation.status = "CHECKED_OUT";
    reservation.checkedOutAt = new Date();
    reservation.checkedOutBy = actor.id;

    await reservation.save({ session });
    if (reservation.groupReservation) {
      groupStatusChange = await synchronizeGroupReservationStatus({ groupId: reservation.groupReservation, session });
    }

    checkedOutReservationId = reservation._id;
    createdHousekeepingTaskId = housekeepingTask._id;
   });
      
   
if (groupStatusChange?.changed) emitGroupReservationStatusEvent({ groupId: groupStatusChange.group._id, status: groupStatusChange.group.status, actorId: actor.id });
const housekeepingTasks = await HousekeepingTask.findById(
  createdHousekeepingTaskId
)
  .populate("room", "roomNumber")
  .populate("assignedStaff", "firstName lastName email role");

console.log("Checkout housekeeping task:", {
  taskNumber: housekeepingTasks?.taskNumber,
  status: housekeepingTasks?.status,
  room: housekeepingTasks?.room?.roomNumber,
  assignedStaff: housekeepingTasks?.assignedStaff?._id?.toString() ?? null
});

if (housekeepingTasks?.assignedStaff) {
  emitHousekeepingTaskCreated(housekeepingTasks);
} else {
  console.log(
    "No housekeeping:task_created event: task has no assigned housekeeper."
  );
}
    return await Reservation.findById(checkedOutReservationId)
      .populate("customer")
      .populate("room")
      .populate("checkedInBy", "firstName lastName email role")
      .populate("checkedOutBy", "firstName lastName email role");
  } finally {
    await session.endSession();
  }
};
