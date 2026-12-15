import { cancelGuestReservation, getGuestReservationById, listGuestReservations } from "../services/guestReservation.service.js";
import { createGuestReservation, listGuestAvailableRooms } from "../services/reservation.service.js";
import { executeIdempotently } from "../services/idempotency.service.js";

export const list = async (req, res, next) => {
  try {
    const result = await listGuestReservations({ email: req.user.email, page: req.query.page, limit: req.query.limit });
    return res.status(200).json({ success: true, data: { reservations: result.reservations }, pagination: result.pagination });
  } catch (error) { return next(error); }
};
export const getOne = async (req, res, next) => {
  try {
    const reservation = await getGuestReservationById({ email: req.user.email, reservationId: req.params.id });
    return res.status(200).json({ success: true, data: { reservation } });
  } catch (error) { return next(error); }
};
export const cancel = async (req, res, next) => {
  try {
    const reservation = await cancelGuestReservation({ email: req.user.email, reservationId: req.params.id, requestId: req.id });
    return res.status(200).json({ success: true, message: "Reservation cancelled successfully", data: { reservation } });
  } catch (error) { return next(error); }
};

export const availability = async (req, res, next) => {
  try {
    const rooms = await listGuestAvailableRooms(req.query || {});
    return res.status(200).json({ success: true, data: { rooms } });
  } catch (error) { return next(error); }
};

export const create = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "guest.reservation.create",
      payload: req.body,
      execute: async (idempotency) => {
        const created = await createGuestReservation({ actor: req.user, ...req.body, idempotency });
        const reservation = await getGuestReservationById({ email: req.user.email, reservationId: created._id });
        return { statusCode: 201, resourceId: reservation._id, body: { success: true, message: "Reservation created successfully", data: { reservation } } };
      },
    });
    return res.status(result.statusCode).json(result.body);
  } catch (error) { return next(error); }
};
