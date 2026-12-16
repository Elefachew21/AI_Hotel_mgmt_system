import { createReview, listGuestReviews, listPublicReviews, listReviews, moderateReview } from "../services/review.service.js";
export const publicList = async (req, res, next) => { try { res.json({ success: true, data: await listPublicReviews(req.query) }); } catch (error) { next(error); } };
export const create = async (req, res, next) => { try { res.status(201).json({ success: true, data: { review: await createReview({ actor: req.user, ...req.body, reservationId: req.params.reservationId }) } }); } catch (error) { next(error); } };
export const createRestaurant = async (req, res, next) => { try { res.status(201).json({ success: true, data: { review: await createReview({ targetType: "RESTAURANT", restaurantOrderToken: req.params.trackingToken, ...req.body }) } }); } catch (error) { next(error); } };
export const mine = async (req, res, next) => { try { res.json({ success: true, data: { reviews: await listGuestReviews({ actor: req.user }) } }); } catch (error) { next(error); } };
export const list = async (req, res, next) => { try { res.json({ success: true, data: await listReviews({ actor: req.user, query: req.query }) }); } catch (error) { next(error); } };
export const moderate = async (req, res, next) => { try { res.json({ success: true, data: { review: await moderateReview({ actor: req.user, id: req.params.id, ...req.body }) } }); } catch (error) { next(error); } };
