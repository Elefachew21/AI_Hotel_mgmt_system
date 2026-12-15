import mongoose from "mongoose";
import MaintenanceRequest from "../models/MaintenanceRequest.js";
import MediaAsset from "../models/MediaAsset.js";
import Room from "../models/Room.js";
import User from "../models/User.js";
import { generateMaintenanceRequestNumber } from "./sequence.service.js";
import { createNotification } from "./notification.service.js";
import { recordAuditEvent } from "./auditLog.service.js";
import { emitMaintenanceEvent } from "../realtime/maintenance.events.js";
import MediaReference from "../models/MediaReference.js";
import { readMediaAsset } from "../media/delivery/media.delivery.service.js";
import { persistImageForOwner } from "../media/media.service.js";
import { localProvider } from "../media/providers/local.provider.js";
import { getProviderByName } from "../media/media.provider.registry.js";
import {
  assertActivePermission,
  findActiveUsersWithPermission,
  hasActivePermission,
} from "./permission.service.js";
import logger from "../config/logger.js";

const ACTIVE_STATUSES = new Set(["REPORTED", "ASSIGNED", "IN_PROGRESS"]);
const LOCATION_TYPES = new Set([
  "ROOM",
  "RESTAURANT",
  "KITCHEN",
  "RECEPTION",
  "LOBBY",
  "FACILITY",
  "OFFICE",
  "EQUIPMENT",
  "OTHER",
]);
const error = (message, statusCode = 400) =>
  Object.assign(new Error(message), { statusCode });

const roleName = (actor) => actor?.roleRef?.name || actor?.role;
const assertRole = (actor, permission) =>
  assertActivePermission(actor, permission);
const assertId = (id, label) => {
  if (!mongoose.isValidObjectId(id)) throw error(`${label} is invalid`, 400);
};
const populate = (query) =>
  query
    .populate("room", "roomNumber status")
    .populate("reportedBy", "firstName lastName email")
    .populate("assignedTo", "firstName lastName email");
const normalizeLocation = (request) => {
  const locationType = request.locationType || "ROOM";
  const locationName = request.locationName || request.room?.roomNumber || null;
  request.locationType = locationType;
  request.locationName = locationName;
  if (locationType !== "ROOM") request.room = null;
  return request;
};
const locationLabel = (request) =>
  request.locationName ||
  request.room?.roomNumber ||
  "Unspecified hotel location";
const eventPayload = (request) => ({
  requestId: request._id.toString(),
  requestNumber: request.requestNumber,
  locationType: request.locationType || "ROOM",
  locationName: locationLabel(request),
  room:
    request.locationType === "ROOM"
      ? request.room?.roomNumber || request.room?.toString() || null
      : null,
  category: request.category,
  severity: request.severity,
  status: request.status,
});

const notifyUsers = async ({ users, type, title, message, request, event }) => {
  const payload = eventPayload(request);
  for (const recipient of users) {
    await createNotification({
      recipient: recipient._id,
      type,
      title,
      message,
      resourceType: "MaintenanceRequest",
      resourceId: request._id,
      eventId: `maintenance:${request._id}:${event}:${recipient._id}`,
    });
  }
  emitMaintenanceEvent(
    event,
    payload,
    users.map((user) => user._id),
  );
};

const recipients = async (includeManagement) => {
  const workerUsers = await findActiveUsersWithPermission("maintenance:work");
  if (!includeManagement) return workerUsers;
  const managers = await findActiveUsersWithPermission(
    "maintenance:management-decision",
  );
  return [
    ...new Map(
      [...workerUsers, ...managers].map((user) => [user._id.toString(), user]),
    ).values(),
  ];
};

export const createMaintenanceRequest = async ({
  actor,
  roomId,
  locationType = "ROOM",
  locationName = null,
  category,
  severity,
  description,
  photos = [],
  photoFiles = [],
  requestId = null,
}) => {
  assertRole(actor, "maintenance:create");
  if (!LOCATION_TYPES.has(locationType))
    throw error("Maintenance location type is invalid", 400);
  if (locationType === "ROOM") assertId(roomId, "Room");
  else if (roomId)
    throw error("Room is not allowed for non-room maintenance", 400);
  else if (!locationName?.trim())
    throw error("Location name is required for non-room maintenance", 400);
  if (locationName && locationName.trim().length > 200)
    throw error("Location name is too long", 400);
  const session = await mongoose.startSession();
  let request;
  const uploadedMedia = [];
  try {
    await session.withTransaction(async () => {
      const room =
        locationType === "ROOM"
          ? await Room.findById(roomId).session(session)
          : null;
      if (locationType === "ROOM") {
        if (!room || !room.isActive) throw error("Room not found", 404);
        const existing = await Room.findOne({
          _id: room._id,
          maintenanceRequest: { $ne: null },
        }).session(session);
        if (existing)
          throw error("Room already has an active maintenance request", 409);
      }
      const requestNumber = await generateMaintenanceRequestNumber(session);
      const [created] = await MaintenanceRequest.create(
        [
          {
            requestNumber,
            locationType,
            locationName: locationName?.trim() || room?.roomNumber || null,
            room: room?._id || null,
            reportedBy: actor.id,
            category,
            severity,
            description: description || null,
            photos: photoFiles.length ? [] : photos,
            requiresManagementReview: severity !== "MINOR",
          },
        ],
        { session },
      );
      request = created;
      if (photoFiles.length) {
        const persistedPhotos = [];
        for (const file of photoFiles) {
          const result = await persistImageForOwner({
            ...file,
            createdBy: actor.id,
            ownerType: "MaintenanceRequest",
            ownerId: created._id,
            purpose: "MAINTENANCE_PHOTO",
            session,
          });
          if (result.physicalCreated)
            for (const object of result.physicalObjects)
              uploadedMedia.push({ object, assetId: result.asset._id });
          persistedPhotos.push({
            mediaAsset: result.asset._id,
            storageKey: result.asset.storageKey,
            mimeType: result.asset.mimeType,
            size: result.asset.fileSize,
            contentHash: result.asset.contentHash,
          });
        }
        created.photos = persistedPhotos;
        await created.save({ session });
      }
      if (
        locationType === "ROOM" &&
        severity === "CRITICAL" &&
        ["AVAILABLE", "DIRTY"].includes(room.status)
      ) {
        const updated = await Room.findOneAndUpdate(
          { _id: room._id, status: room.status, maintenanceRequest: null },
          {
            $set: { status: "OUT_OF_SERVICE", maintenanceRequest: created._id },
          },
          { new: true, session },
        );
        if (!updated)
          throw error("Room changed during maintenance report; retry", 409);
        request.previousRoomStatus = room.status;
        await request.save({ session });
      }
      await recordAuditEvent({
        actor: actor.id,
        actorRole: roleName(actor),
        action: "MAINTENANCE_REPORTED",
        resourceType: "MaintenanceRequest",
        resourceId: created._id,
        requestId,
        details: {
          requestNumber: created.requestNumber,
          locationType,
          locationName: created.locationName,
          room: room?.roomNumber || null,
          severity,
          category,
        },
        session,
      });
    });
  } catch (failure) {
    for (const uploaded of uploadedMedia) {
      const stillExists = await MediaAsset.exists({ _id: uploaded.assetId });
      const stillReferenced = await MediaReference.exists({
        mediaAsset: uploaded.assetId,
      });
      if (!stillExists && !stillReferenced)
        await getProviderByName(uploaded.object.provider)
          .delete(uploaded.object)
          .catch(() => undefined);
    }
    throw failure;
  } finally {
    await session.endSession();
  }
  const full = normalizeLocation(
    await populate(MaintenanceRequest.findById(request._id)),
  );
  const users = await recipients(severity !== "MINOR");
  await notifyUsers({
    users,
    type: "MAINTENANCE_REPORTED",
    title: `Maintenance ${severity.toLowerCase()} defect`,
    message: `${locationLabel(full)} reported a ${category.toLowerCase()} defect (${severity.toLowerCase()})`,
    request: full,
    event: "reported",
  });
  return full;
};

export const listMaintenanceRequests = async (filter = {}) => {
  const query = {};
  for (const key of [
    "status",
    "severity",
    "category",
    "room",
    "assignedTo",
    "reportedBy",
  ])
    if (filter[key]) {
      assertIdIfRef(key, filter[key]);
      query[key] = filter[key];
    }
  if (filter.requiresManagementReview !== undefined)
    query.requiresManagementReview = filter.requiresManagementReview === "true";
  const page = Math.max(Number.parseInt(filter.page, 10) || 1, 1);
  const limit = Math.min(
    Math.max(Number.parseInt(filter.limit, 10) || 20, 1),
    100,
  );
  const [items, total] = await Promise.all([
    populate(
      MaintenanceRequest.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ).lean(),
    MaintenanceRequest.countDocuments(query),
  ]);
  items.forEach(normalizeLocation);
  return {
    requests: items,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  };
};
const assertIdIfRef = (key, value) => {
  if (["room", "assignedTo", "reportedBy"].includes(key)) assertId(value, key);
};
export const getMaintenanceRequest = async (id) => {
  assertId(id, "Maintenance request");
  const result = await populate(MaintenanceRequest.findById(id));
  if (!result) throw error("Maintenance request not found", 404);
  return normalizeLocation(result);
};

export const getMaintenancePhoto = async ({
  id,
  storageKey,
  variant = "ORIGINAL",
  actor,
}) => {
  assertId(id, "Maintenance request");
  let stage = "load-request";
  let assetId = null;
  let provider = null;
  try {
    const request = await MaintenanceRequest.findById(id).select(
      "reportedBy assignedTo photos",
    );
    if (!request) throw error("Maintenance request not found", 404);
    const manager = hasActivePermission(actor, "maintenance:management-decision");
    const related = [request.reportedBy, request.assignedTo]
      .filter(Boolean)
      .some((userId) => userId.toString() === actor.id.toString());
    if (!manager && !related)
      throw error("You do not have access to this maintenance photo", 403);
    const photo = request.photos.find(
      (item) => item.storageKey === storageKey || item._id.toString() === storageKey,
    );
    if (!photo) throw error("Maintenance photo not found", 404);
    assetId = photo.mediaAsset?.toString() || null;
    if (photo.mediaAsset) {
      stage = "validate-media-reference";
      const reference = await MediaReference.findOne({
        mediaAsset: photo.mediaAsset,
        ownerType: "MaintenanceRequest",
        ownerId: request._id,
        purpose: "MAINTENANCE_PHOTO",
      });
      if (!reference) throw error("Maintenance photo reference not found", 404);
      stage = "read-media-asset";
      const asset = await MediaAsset.findById(photo.mediaAsset).select("provider");
      provider = asset?.provider || null;
      const result = await readMediaAsset(photo.mediaAsset, variant);
      return {
        buffer: result.buffer,
        mimeType:
          result.variant.mimeType || photo.mimeType || "application/octet-stream",
      };
    }
    stage = "read-legacy-local-photo";
    try {
      return {
        buffer: await localProvider.read({ storageKey: photo.storageKey }),
        mimeType: photo.mimeType || "application/octet-stream",
      };
    } catch (_error) {
      throw error("Maintenance photo not found", 404);
    }
  } catch (caught) {
    if (!Number.isInteger(caught.statusCode) || caught.statusCode >= 500) {
      logger.error(
        {
          err: caught,
          operation: "maintenance.photo.read",
          maintenanceId: id,
          photoKey: storageKey,
          assetId,
          provider,
          variant,
          stage,
        },
        "Maintenance photo retrieval failed",
      );
    }
    throw caught;
  }
};

const loadActorRequest = async (id) => {
  assertId(id, "Maintenance request");
  const request = await MaintenanceRequest.findById(id);
  if (!request) throw error("Maintenance request not found", 404);
  return request;
};
const emitAndReturn = async (
  request,
  event,
  actor,
  requestId,
  action,
  details = {},
) => {
  await recordAuditEvent({
    actor: actor.id,
    actorRole: roleName(actor),
    action,
    resourceType: "MaintenanceRequest",
    resourceId: request._id,
    requestId,
    details,
  });
  const full = await getMaintenanceRequest(request._id);
  emitMaintenanceEvent(
    event,
    eventPayload(full),
    [actor.id, full.assignedTo?._id, full.reportedBy?._id].filter(Boolean),
  );
  return full;
};

export const assignMaintenanceRequest = async ({
  actor,
  id,
  assignedTo,
  requestId,
}) => {
  assertRole(actor, "maintenance:assign");
  assertId(assignedTo, "Assignee");
  const technician = await User.findOne({
    _id: assignedTo,
    status: "ACTIVE",
  }).populate({
    path: "roleRef",
    select: "name isActive permissions",
    populate: { path: "permissions", select: "key isActive" },
  });
  if (
    !technician ||
    !hasActivePermission(technician, "maintenance:work") ||
    !hasActivePermission(technician, "maintenance:start") ||
    !hasActivePermission(technician, "maintenance:complete")
  )
    throw error("Assignee is not an active maintenance worker", 400);
  const request = await MaintenanceRequest.findOneAndUpdate(
    { _id: id, status: "REPORTED" },
    { $set: { assignedTo: technician._id, status: "ASSIGNED" } },
    { new: true },
  );
  if (!request)
    throw error("Request cannot be assigned in its current state", 409);
  const result = await emitAndReturn(
    request,
    "assigned",
    actor,
    requestId,
    "MAINTENANCE_ASSIGNED",
    { assignedTo },
  );
  await notifyUsers({
    users: [technician],
    type: "MAINTENANCE_ASSIGNED",
    title: "Maintenance request assigned",
    message: `Maintenance request ${result.requestNumber} was assigned to you`,
    request: result,
    event: "assigned",
  });
  return result;
};

export const startMaintenanceRequest = async ({ actor, id, requestId }) => {
  assertRole(actor, "maintenance:start");
  const session = await mongoose.startSession();
  let request;
  try {
    await session.withTransaction(async () => {
      request = await MaintenanceRequest.findById(id).session(session);
      if (!request) throw error("Maintenance request not found", 404);
      if (!["REPORTED", "ASSIGNED"].includes(request.status))
        throw error("Request cannot be started in its current state", 409);
      if (request.severity === "MAJOR" && request.requiresManagementReview)
        throw error(
          "Management review is required before starting this request",
          409,
        );
      if (
        request.assignedTo &&
        request.assignedTo.toString() !== actor.id &&
        !hasActivePermission(actor, "maintenance:management-decision")
      )
        throw error("Only the assigned technician may start this request", 403);
      if (!request.assignedTo) request.assignedTo = actor.id;
      const isRoom = (request.locationType || "ROOM") === "ROOM";
      if (isRoom) {
        const room = await Room.findById(request.room).session(session);
        if (!room) throw error("Room not found", 404);
        if (
          room.maintenanceRequest &&
          room.maintenanceRequest.toString() !== request._id.toString()
        )
          throw error("Room is controlled by another maintenance request", 409);
        if (!["OUT_OF_SERVICE", "AVAILABLE", "DIRTY"].includes(room.status))
          throw error(
            "Maintenance cannot start for the current room status",
            409,
          );
        if (!room.maintenanceRequest) {
          request.previousRoomStatus = room.status;
          const updated = await Room.findOneAndUpdate(
            { _id: room._id, status: room.status, maintenanceRequest: null },
            {
              $set: {
                status: "OUT_OF_SERVICE",
                maintenanceRequest: request._id,
              },
            },
            { new: true, session },
          );
          if (!updated)
            throw error("Room changed during maintenance start; retry", 409);
        }
      }
      request.status = "IN_PROGRESS";
      request.startedAt = new Date();
      request.startedBy = actor.id;
      await request.save({ session });
      await recordAuditEvent({
        actor: actor.id,
        actorRole: roleName(actor),
        action: "MAINTENANCE_STARTED",
        resourceType: "MaintenanceRequest",
        resourceId: request._id,
        requestId,
        details: {
          requestNumber: request.requestNumber,
          locationType: request.locationType || "ROOM",
          locationName: request.locationName,
        },
        session,
      });
    });
  } finally {
    await session.endSession();
  }
  const full = await getMaintenanceRequest(request._id);
  emitMaintenanceEvent(
    "started",
    eventPayload(full),
    [actor.id, full.assignedTo?._id].filter(Boolean),
  );
  return full;
};

export const completeMaintenanceRequest = async ({
  actor,
  id,
  resolutionNotes,
  requestId,
}) => {
  assertRole(actor, "maintenance:complete");
  const session = await mongoose.startSession();
  let request;
  try {
    await session.withTransaction(async () => {
      request = await MaintenanceRequest.findById(id).session(session);
      if (!request) throw error("Maintenance request not found", 404);
      if (request.status !== "IN_PROGRESS")
        throw error("Request cannot be completed in its current state", 409);
      if (
        request.assignedTo &&
        request.assignedTo.toString() !== actor.id &&
        !hasActivePermission(actor, "maintenance:management-decision")
      )
        throw error(
          "Only the assigned technician may complete this request",
          403,
        );
      const isRoom = (request.locationType || "ROOM") === "ROOM";
      if (isRoom) {
        const room = await Room.findById(request.room).session(session);
        if (
          room?.maintenanceRequest &&
          room.maintenanceRequest.toString() !== request._id.toString()
        )
          throw error("Room is controlled by another operation", 409);
        if (room?.maintenanceRequest?.toString() === request._id.toString()) {
          const restored = await Room.findOneAndUpdate(
            {
              _id: room._id,
              maintenanceRequest: request._id,
              status: "OUT_OF_SERVICE",
            },
            {
              $set: { status: request.previousRoomStatus || "DIRTY" },
              $unset: { maintenanceRequest: 1 },
            },
            { new: true, session },
          );
          if (!restored)
            throw error(
              "Room ownership changed; management review is required",
              409,
            );
        }
      }
      request.status = "COMPLETED";
      request.completedAt = new Date();
      request.completedBy = actor.id;
      request.resolutionNotes = resolutionNotes || null;
      await request.save({ session });
      await recordAuditEvent({
        actor: actor.id,
        actorRole: roleName(actor),
        action: "MAINTENANCE_COMPLETED",
        resourceType: "MaintenanceRequest",
        resourceId: request._id,
        requestId,
        details: {
          requestNumber: request.requestNumber,
          locationType: request.locationType || "ROOM",
          locationName: request.locationName,
        },
        session,
      });
    });
  } finally {
    await session.endSession();
  }
  const full = await getMaintenanceRequest(request._id);
  emitMaintenanceEvent(
    "completed",
    eventPayload(full),
    [actor.id, full.reportedBy?._id].filter(Boolean),
  );
  return full;
};

export const cancelMaintenanceRequest = async ({ actor, id, requestId }) => {
  assertRole(actor, "maintenance:cancel");
  const session = await mongoose.startSession();
  let request;
  try {
    await session.withTransaction(async () => {
      request = await MaintenanceRequest.findOne({
        _id: id,
        status: { $in: ["REPORTED", "ASSIGNED"] },
      }).session(session);
      if (!request)
        throw error("Request cannot be cancelled in its current state", 409);
      const isRoom = (request.locationType || "ROOM") === "ROOM";
      if (isRoom) {
        const room = await Room.findById(request.room).session(session);
        if (
          room?.maintenanceRequest &&
          room.maintenanceRequest.toString() !== request._id.toString()
        )
          throw error("Room is controlled by another operation", 409);
        if (room?.maintenanceRequest?.toString() === request._id.toString()) {
          const released = await Room.findOneAndUpdate(
            {
              _id: room._id,
              maintenanceRequest: request._id,
              status: "OUT_OF_SERVICE",
            },
            {
              $set: { status: request.previousRoomStatus || "DIRTY" },
              $unset: { maintenanceRequest: 1 },
            },
            { new: true, session },
          );
          if (!released) throw error("Room ownership changed; retry", 409);
        }
      }
      request.status = "CANCELLED";
      request.cancelledAt = new Date();
      request.cancelledBy = actor.id;
      await request.save({ session });
      await recordAuditEvent({
        actor: actor.id,
        actorRole: roleName(actor),
        action: "MAINTENANCE_CANCELLED",
        resourceType: "MaintenanceRequest",
        resourceId: request._id,
        requestId,
        details: {
          requestNumber: request.requestNumber,
          locationType: request.locationType || "ROOM",
          locationName: request.locationName,
        },
        session,
      });
    });
  } finally {
    await session.endSession();
  }
  const result = await getMaintenanceRequest(request._id);
  emitMaintenanceEvent(
    "cancelled",
    eventPayload(result),
    [actor.id, result.reportedBy?._id].filter(Boolean),
  );
  return result;
};

export const decideMaintenance = async ({
  actor,
  id,
  decision,
  reason,
  requestId,
}) => {
  assertRole(actor, "maintenance:management-decision");
  const session = await mongoose.startSession();
  let request;
  try {
    await session.withTransaction(async () => {
      request = await MaintenanceRequest.findById(id).session(session);
      if (!request) throw error("Maintenance request not found", 404);
      if (
        !request.requiresManagementReview ||
        !["MAJOR", "CRITICAL"].includes(request.severity)
      )
        throw error("This request does not require management review", 409);
      const isRoom = (request.locationType || "ROOM") === "ROOM";
      if (isRoom) {
        const room = await Room.findById(request.room).session(session);
        if (!room) throw error("Room not found", 404);
        if (decision === "TAKE_OUT_OF_SERVICE") {
          if (
            !["AVAILABLE", "DIRTY"].includes(room.status) &&
            room.maintenanceRequest?.toString() !== request._id.toString()
          )
            throw error(
              "Room cannot be taken out of service in its current state",
              409,
            );
          if (!room.maintenanceRequest) {
            request.previousRoomStatus = room.status;
            const updated = await Room.findOneAndUpdate(
              { _id: room._id, status: room.status, maintenanceRequest: null },
              {
                $set: {
                  status: "OUT_OF_SERVICE",
                  maintenanceRequest: request._id,
                },
              },
              { new: true, session },
            );
            if (!updated)
              throw error(
                "Room changed during management decision; retry",
                409,
              );
          }
        }
      }
      request.managementDecision = decision;
      request.managementDecisionBy = actor.id;
      request.managementDecisionAt = new Date();
      request.managementDecisionReason = reason;
      request.requiresManagementReview = false;
      await request.save({ session });
      await recordAuditEvent({
        actor: actor.id,
        actorRole: roleName(actor),
        action: "MAINTENANCE_MANAGEMENT_DECISION",
        resourceType: "MaintenanceRequest",
        resourceId: request._id,
        requestId,
        details: {
          requestNumber: request.requestNumber,
          locationType: request.locationType || "ROOM",
          locationName: request.locationName,
          decision,
          reason,
        },
        session,
      });
    });
  } finally {
    await session.endSession();
  }
  const full = await getMaintenanceRequest(request._id);
  emitMaintenanceEvent(
    "management-decision",
    { ...eventPayload(full), decision },
    [actor.id, full.reportedBy?._id].filter(Boolean),
  );
  return full;
};
