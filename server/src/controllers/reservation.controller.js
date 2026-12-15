import { createReservation, getReservationById, listReservations, updateReservation } from "../services/reservation.service.js";
import {
  executeIdempotently,
  toPlain,
} from "../services/idempotency.service.js";
import { emitFeatureEvent } from "../realtime/feature.events.js";

const create = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "reservation.create",
      payload: req.body,
      execute: async (idempotency) => {
        const reservation = await createReservation({
          actor: req.user,
          ...req.body,
          idempotency,
        });
        return {
          statusCode: 201,
          resourceId: reservation._id,
          body: {
            success: true,
            message: "Reservation Created Successfully ",
            data: { reservation: toPlain(reservation) },
          },
        };
      },
    });
    if (!result.replay) {
      const reservation = result.body.data.reservation;
      emitFeatureEvent("reservations", "created", {
        eventId: `reservation:${reservation._id}:created`,
        resourceId: reservation._id,
        status: reservation.status,
        roomId: reservation.room,
        occurredAt: new Date().toISOString(),
        actorId: req.user.id,
      });
    }
    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
};
const list = async (req, res, next) => {
  try {
    const result = await listReservations(req.query || {});
    return res.status(200).json({ success: true, data: { reservations: result.reservations }, pagination: result.pagination });
  } catch (error) {
    return next(error);
  }
};
const getOne = async (req, res, next) => {
  try {
    const reservation = await getReservationById(req.params.id);
    return res.status(200).json({ success: true, data: { reservation } });
  } catch (error) {
    return next(error);
  }
};
const update = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: `reservation.update:${req.params.id}`,
      payload: req.body,
      execute: async () => ({
        statusCode: 200,
        resourceId: req.params.id,
        body: { success: true, data: { reservation: toPlain(await updateReservation({ actor: req.user, reservationId: req.params.id, ...req.body })) } },
      }),
    });
    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    return next(error);
  }
};
export { create, list, getOne, update };
