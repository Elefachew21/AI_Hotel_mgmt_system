import crypto from "node:crypto";
import IdempotencyRecord from "../models/IdempotencyRecord.js";

const DEFAULT_RETENTION_MS = 24 * 60 * 60 * 1000;
const PROCESSING_LEASE_MS = 2 * 60 * 1000;

const stableSerialize = (value) => {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw operationError("Invalid Date value in idempotency payload", 400);
    }
    return `date:${JSON.stringify(value.toISOString())}`;
  }
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableSerialize(value[key])}`)
    .join(",")}}`;
};

const hash = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");

const operationError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

export const toPlain = (value) =>
  value && typeof value.toObject === "function" ? value.toObject() : value;

export const requireIdempotencyKey = (req) => {
  const key = req.get("Idempotency-Key")?.trim();
  if (!key || key.length > 200) {
    throw operationError(
      "A valid Idempotency-Key header is required for this operation",
      400,
    );
  }
  return key;
};

export const getIdempotencyScope = (req, publicScope = null) => {
  if (req.user?.id) return `user:${req.user.id}`;
  if (publicScope) return `public:${hash(publicScope)}`;
  throw operationError("An idempotency scope is required", 400);
};

const claimRecord = async ({ scope, operation, keyHash, requestHash, now }) => {
  const expiresAt = new Date(now.getTime() + DEFAULT_RETENTION_MS);
  const processingExpiresAt = new Date(now.getTime() + PROCESSING_LEASE_MS);

  try {
    return {
      record: await IdempotencyRecord.create({
        scope,
        operation,
        keyHash,
        requestHash,
        status: "PROCESSING",
        processingExpiresAt,
        expiresAt,
      }),
      replay: false,
    };
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }

  const existing = await IdempotencyRecord.findOne({
    scope,
    operation,
    keyHash,
  });
  if (!existing) throw operationError("Unable to claim idempotency key", 409);

  if (existing.requestHash !== requestHash) {
    throw operationError(
      "Idempotency-Key was already used with a different request payload",
      409,
    );
  }

  if (existing.status === "SUCCEEDED") {
    return { record: existing, replay: true };
  }

  const stale =
    existing.status === "FAILED" ||
    !existing.processingExpiresAt ||
    existing.processingExpiresAt <= now;
  if (!stale) {
    throw operationError(
      "An equivalent request is still being processed; retry later",
      409,
    );
  }

  const reclaimed = await IdempotencyRecord.findOneAndUpdate(
    {
      _id: existing._id,
      requestHash,
      $or: [
        { status: "FAILED" },
        { processingExpiresAt: null },
        { processingExpiresAt: { $lte: now } },
      ],
    },
    {
      $set: {
        status: "PROCESSING",
        processingExpiresAt,
        errorCode: null,
        responseStatus: null,
        responseBody: null,
        expiresAt,
      },
    },
    { new: true },
  );

  if (!reclaimed) {
    throw operationError(
      "An equivalent request is still being processed; retry later",
      409,
    );
  }
  return { record: reclaimed, replay: false };
};

export const executeIdempotently = async ({
  req,
  operation,
  payload,
  publicScope = null,
  execute,
}) => {
  const key = requireIdempotencyKey(req);
  const scope = getIdempotencyScope(req, publicScope);
  const keyHash = hash(key);
  const requestHash = hash(stableSerialize(payload));
  const { record, replay } = await claimRecord({
    scope,
    operation,
    keyHash,
    requestHash,
    now: new Date(),
  });

  if (replay) {
    return {
      replay: true,
      statusCode: record.responseStatus,
      body: record.responseBody,
    };
  }

  try {
    const result = await execute({ scope, keyHash, requestHash });
    await IdempotencyRecord.updateOne(
      { _id: record._id, status: "PROCESSING" },
      {
        $set: {
          status: "SUCCEEDED",
          processingExpiresAt: null,
          responseStatus: result.statusCode,
          responseBody: result.body,
          resourceId: result.resourceId ?? null,
        },
      },
    );
    return { replay: false, ...result };
  } catch (error) {
    await IdempotencyRecord.updateOne(
      { _id: record._id, status: "PROCESSING" },
      {
        $set: {
          status: "FAILED",
          processingExpiresAt: null,
          errorCode: error.code ? String(error.code) : "OPERATION_FAILED",
        },
      },
    );
    throw error;
  }
};
