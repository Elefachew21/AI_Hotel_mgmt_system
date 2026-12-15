import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import logger from "../config/logger.js";
import User from "../models/User.js";
// Sensitive fields must never be stored in audit details.
const sensitiveKeyPattern =
  /password|token|secret|authorization|cookie|card|cvv|otp|verification|reset|smtp|privateKey|apiKey/i;

const sanitizeDetails = (value, depth = 0) => {
  // Prevent excessively deep nested objects.
  if (depth > 5) return "[MAX_DEPTH]";

  if (value === null || value === undefined) {
    return value;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? "[INVALID_DATE]"
      : value.toISOString();
  }

  if (value instanceof mongoose.Types.ObjectId) {
    return value.toString();
  }

  if (typeof value === "string") {
    return value.slice(0, 500);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeDetails(item, depth + 1));
  }

  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);

    // Accept only plain objects.
    if (prototype !== Object.prototype && prototype !== null) {
      return "[UNSUPPORTED_OBJECT]";
    }

    const result = {};
    const entries = Object.entries(value).slice(0, 50);

    for (const [key, item] of entries) {
      if (sensitiveKeyPattern.test(key)) {
        result[key] = "[REDACTED]";
        continue;
      }

      result[key] = sanitizeDetails(item, depth + 1);
    }

    return result;
  }

  return "[UNSUPPORTED_VALUE]";
};

const recordAuditEvent = async ({
  actor = null,
  actorRole = null,
  action,
  resourceType,
  resourceId = null,
  outcome = "SUCCESS",
  requestId = null,
  details = {},
  session = null,
}) => {
  try {
    const safeDetails = sanitizeDetails(details) ?? {};
    const actorSnapshot = actor
      ? await User.findById(actor).select("firstName lastName email role").session(session || null).lean()
      : null;

    const [record] = await AuditLog.create(
      [
        {
          actor,
          actorRole,
          actorSnapshot: actorSnapshot ? { firstName: actorSnapshot.firstName, lastName: actorSnapshot.lastName, email: actorSnapshot.email, role: actorRole || actorSnapshot.role } : undefined,
          action,
          resourceType,
          resourceId: resourceId === null ? null : String(resourceId),
          outcome,
          requestId,
          details: safeDetails,
        },
      ],
      session ? { session } : {},
    );

    return record;
  } catch (error) {
    logger.error(
      {
        err: error,
        action,
        resourceType,
        requestId,
      },
      "Failed to record audit event",
    );

    throw error;
  }
};

export { recordAuditEvent };

export const listAuditEvents = async ({ page = 1, limit = 25, action = "", resourceType = "", outcome = "", actor = "" } = {}) => {
  const currentPage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const pageSize = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100);
  const filter = {};
  if (action) filter.action = String(action).trim().slice(0, 120);
  if (resourceType) filter.resourceType = String(resourceType).trim().slice(0, 80);
  if (outcome) {
    const normalized = String(outcome).trim().toUpperCase();
    if (!["SUCCESS", "FAILURE"].includes(normalized)) throw Object.assign(new Error("Audit outcome is invalid"), { statusCode: 400 });
    filter.outcome = normalized;
  }
  if (actor && mongoose.isValidObjectId(actor)) filter.actor = actor;
  else if (actor) throw Object.assign(new Error("Audit actor is invalid"), { statusCode: 400 });
  const [events, total] = await Promise.all([
    AuditLog.find(filter).populate("actor", "firstName lastName email").sort({ createdAt: -1, _id: -1 }).skip((currentPage - 1) * pageSize).limit(pageSize).lean(),
    AuditLog.countDocuments(filter),
  ]);
  return { events, pagination: { currentPage, pageSize, total, totalPages: Math.ceil(total / pageSize), hasNextPage: currentPage * pageSize < total, hasPreviousPage: currentPage > 1 } };
};
