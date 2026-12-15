import logger from "../config/logger.js";

export const errorHandler = (error, req, res, next) => {
  const statusCode = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 600 ? error.statusCode : 500;
  if (statusCode >= 500) logger.error({ requestId: req.id, error }, "Unhandled request error");
  return res.status(statusCode).json({ success: false, code: statusCode === 500 ? "INTERNAL_ERROR" : (error.code || "REQUEST_FAILED"), message: statusCode === 500 ? "Internal server error" : error.message });
};
