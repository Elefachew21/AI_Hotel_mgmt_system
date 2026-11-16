import { randomUUID } from "node:crypto";
import pinoHttp from "pino-http";
import logger from "../config/logger.js";

export const requestLogger = pinoHttp({
  logger,
  genReqId(req, res) { const id = randomUUID(); res.setHeader("X-Request-ID", id); return id; },
  serializers: { req(req) { return { id: req.id, method: req.method, url: req.url?.split("?")[0] }; } },
});
