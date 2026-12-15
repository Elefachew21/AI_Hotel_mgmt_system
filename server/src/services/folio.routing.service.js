import Folio from "../models/Folio.js";
import GroupReservation from "../models/GroupReservation.js";
import Reservation from "../models/Reservation.js";

const routingError = (message, statusCode = 409) => Object.assign(new Error(message), { statusCode });

export const resolveChargeFolio = async ({ reservation, session }) => {
  if (!reservation?._id || !session) {
    throw routingError("A reservation and active transaction session are required", 400);
  }

  // This write serializes billing-mode changes with charge posting. The
  // refreshed document is the authoritative routing decision for this txn.
  const lockedReservation = await Reservation.findOneAndUpdate(
    { _id: reservation._id },
    { $inc: { billingVersion: 1 } },
    { new: true, session },
  );
  if (!lockedReservation) throw routingError("Reservation not found", 404);

  if (lockedReservation.billingMode === "MASTER") {
    if (!lockedReservation.groupReservation) {
      throw routingError("Master billing requires a group reservation", 409);
    }
    const group = await GroupReservation.findById(lockedReservation.groupReservation).session(session);
    if (!group) throw routingError("Group reservation not found for Master billing", 404);

    const masterFolio = group.masterFolio
      ? await Folio.findOne({ _id: group.masterFolio, groupReservation: group._id }).session(session)
      : await Folio.findOne({ groupReservation: group._id }).session(session);
    if (!masterFolio) throw routingError("An existing Master Folio is required for this charge", 409);
    if (masterFolio.status !== "OPEN") throw routingError("Cannot post a charge to a closed Master Folio", 409);
    return { reservation: lockedReservation, group, folio: masterFolio, isMaster: true };
  }

  const individualFolio = await Folio.findOne({ reservation: lockedReservation._id }).session(session);
  if (!individualFolio) throw routingError("Folio not found for this reservation", 404);
  if (individualFolio.status !== "OPEN") throw routingError("Cannot post a charge to a closed folio", 409);
  return { reservation: lockedReservation, folio: individualFolio, isMaster: false };
};
