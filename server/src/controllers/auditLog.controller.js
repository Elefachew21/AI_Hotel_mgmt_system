import { listAuditEvents } from "../services/auditLog.service.js";

export const list = async (req, res, next) => {
  try {
    const result = await listAuditEvents(req.query);
    return res.status(200).json({ success: true, data: result });
  } catch (error) { return next(error); }
};
