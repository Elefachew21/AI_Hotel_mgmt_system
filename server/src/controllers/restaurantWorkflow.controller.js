import { getPublicOrder, getPublicBill, requestPublicBill } from "../services/restaurantBill.service.js";
import { assignWaiterToTable, getTableAssignments, getActiveWaiters } from "../services/restaurantAssignment.service.js";
import { markKotServed } from "../services/kitchenOrderTicket.service.js";

export const getPublicOrderTracking = async (req, res, next) => { try { return res.json({ success: true, data: { order: await getPublicOrder(req.params.token) } }); } catch (e) { next(e); } };
export const getPublicRestaurantBill = async (req, res, next) => { try { return res.json({ success: true, data: { bill: await getPublicBill(req.params.token) } }); } catch (e) { next(e); } };
export const requestRestaurantBill = async (req, res, next) => { try { return res.json({ success: true, data: { bill: await requestPublicBill(req.params.token) } }); } catch (e) { next(e); } };
export const assignRestaurantWaiter = async (req, res, next) => { try { return res.status(201).json({ success: true, data: { assignment: await assignWaiterToTable({ actor: req.user, tableId: req.params.tableId, waiterId: req.body.waiterId }) } }); } catch (e) { next(e); } };
export const listRestaurantAssignments = async (req, res, next) => { try { return res.json({ success: true, data: { assignments: await getTableAssignments(req.user) } }); } catch (e) { next(e); } };
export const listRestaurantWaiters = async (req, res, next) => { try { return res.json({ success: true, data: { waiters: await getActiveWaiters(req.user) } }); } catch (e) { next(e); } };
export const serveKot = async (req, res, next) => { try { return res.json({ success: true, data: { kot: await markKotServed(req.params.id, req.user) } }); } catch (e) { next(e); } };
