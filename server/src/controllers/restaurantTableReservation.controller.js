import { createRestaurantTableReservation, getPublicRestaurantTableReservation, getTableForReservationToken, listRestaurantTableReservations, updateRestaurantTableReservation } from "../services/restaurantTableReservation.service.js";

export const createPublic = async (req, res, next) => { try { return res.status(201).json({ success: true, data: { reservation: await createRestaurantTableReservation(req.body) } }); } catch (error) { next(error); } };
export const getPublic = async (req, res, next) => { try { return res.json({ success: true, data: { reservation: await getPublicRestaurantTableReservation(req.params.token) } }); } catch (error) { next(error); } };
export const list = async (req, res, next) => { try { return res.json({ success: true, data: { reservations: await listRestaurantTableReservations(req.query) } }); } catch (error) { next(error); } };
export const update = async (req, res, next) => { try { return res.json({ success: true, data: { reservation: await updateRestaurantTableReservation({ id: req.params.id, actor: req.user, ...req.body }) } }); } catch (error) { next(error); } };
export { getTableForReservationToken };
