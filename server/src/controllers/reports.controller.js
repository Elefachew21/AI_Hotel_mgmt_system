import { getInventoryReport, getReportsOverview, getRevenueReport } from "../services/reports.service.js";

export const overview = async (req, res, next) => { try { return res.json({ success: true, data: { report: await getReportsOverview(req.user, req.query.period) } }); } catch (error) { return next(error); } };
export const revenue = async (req, res, next) => { try { return res.json({ success: true, data: { report: await getRevenueReport(req.user, req.query.period) } }); } catch (error) { return next(error); } };
export const inventory = async (req, res, next) => { try { return res.json({ success: true, data: { report: await getInventoryReport(req.user, req.query.period) } }); } catch (error) { return next(error); } };
