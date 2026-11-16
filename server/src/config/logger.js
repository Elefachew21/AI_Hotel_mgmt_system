import pino from "pino";

export default pino({
  level: process.env.LOG_LEVEL || "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "password",
      "passwordHash",
      "refreshToken",
    ],
    censor: "[REDACTED]",
  },
});
