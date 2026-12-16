import { getDashboardSummary } from "../services/dashboard.service.js";

export const summary = async (req, res, next) => {
  try {
    return res.json({ success: true, data: { summary: await getDashboardSummary(req.user, { period: req.query.period }) } });
  } catch (error) {
    return next(error);
  }
};
