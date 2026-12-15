import mongoose from "mongoose";
import HousekeepingTask from "../models/HousekeepingTask.js";
import Room from "../models/Room.js";
import User from "../models/User.js";
import { generateHousekeepingTaskNumber } from "./sequence.service.js";
import {
  emitHousekeepingTaskStarted,
  emitHousekeepingTaskCompleted,
  emitHousekeepingTaskAssigned,
} from "../realtime/housekeeping.events.js";
import { assertActivePermission, hasActivePermission } from "./permission.service.js";

const actorId = (actor) => actor?.id || actor?._id;
const assertTaskAccess = (actor, task, permission) => {
  assertActivePermission(actor, permission);
  const id = actorId(actor)?.toString();
  const assigned = task.assignedStaff?.toString();
  if (assigned !== id && !hasActivePermission(actor, "housekeeping:read-all")) {
    const error = new Error("You are not assigned to this housekeeping task");
    error.statusCode = 403;
    throw error;
  }
};
const taskPopulate = (query) => query
  .populate("room", "roomNumber floor status roomType roomTypeRef")
  .populate("assignedStaff", "firstName lastName email role status")
  .populate("sourceReservation", "reservationNumber");
const assertCanReadTasks = (actor) => {
  if (!hasActivePermission(actor, "housekeeping:read-all") && !hasActivePermission(actor, "housekeeping:start") && !hasActivePermission(actor, "housekeeping:complete")) {
    const error = new Error("You do not have permission to view housekeeping tasks"); error.statusCode = 403; throw error;
  }
};
const escaped = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const listHousekeepingTasks = async ({ actor, page = 1, limit = 25, status = "", roomId = "", assignedStaff = "", reason = "", search = "" }) => {
  assertCanReadTasks(actor);
  const currentPage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const pageSize = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100);
  const filter = {};
  const canReadAll = hasActivePermission(actor, "housekeeping:read-all");
  if (status) filter.status = String(status).trim().toUpperCase();
  if (reason) filter.reason = String(reason).trim().toUpperCase();
  if (roomId && mongoose.isValidObjectId(roomId)) filter.room = roomId;
  if (assignedStaff && canReadAll && mongoose.isValidObjectId(assignedStaff)) filter.assignedStaff = assignedStaff;
  const normalizedSearch = String(search || "").trim().slice(0, 100);
  if (normalizedSearch) {
    const expression = new RegExp(escaped(normalizedSearch), "i");
    const rooms = await Room.find({ roomNumber: expression }).select("_id").lean();
    filter.$or = [{ taskNumber: expression }, { room: { $in: rooms.map((room) => room._id) } }];
  }
  const [totalTasks, tasks] = await Promise.all([
    HousekeepingTask.countDocuments(filter),
    taskPopulate(HousekeepingTask.find(filter).sort({ createdAt: -1, _id: -1 }).skip((currentPage - 1) * pageSize).limit(pageSize)).lean(),
  ]);
  return { tasks, pagination: { currentPage, pageSize, totalTasks, totalPages: Math.ceil(totalTasks / pageSize), hasPreviousPage: currentPage > 1, hasNextPage: currentPage * pageSize < totalTasks } };
};
export const getHousekeepingTask = async (taskId, actor) => {
  assertCanReadTasks(actor);
  const task = mongoose.isValidObjectId(taskId) ? await taskPopulate(HousekeepingTask.findById(taskId)).lean() : null;
  if (!task) {
    const error = new Error("Housekeeping task not found"); error.statusCode = 404; throw error;
  }
  return task;
};
export const assignHousekeepingTask = async (taskId, housekeeperId, actor) => {
  assertActivePermission(actor, "housekeeping:read-all");
  if (!mongoose.isValidObjectId(taskId)) { const error = new Error("Housekeeping task not found"); error.statusCode = 404; throw error; }
  if (housekeeperId !== null && !mongoose.isValidObjectId(housekeeperId)) { const error = new Error("Choose a valid housekeeper"); error.statusCode = 400; throw error; }
  const session = await mongoose.startSession();
  try {
    let savedId;
    await session.withTransaction(async () => {
      const task = await HousekeepingTask.findById(taskId).session(session);
      if (!task) { const error = new Error("Housekeeping task not found"); error.statusCode = 404; throw error; }
      if (task.status !== "PENDING") { const error = new Error("Only pending housekeeping tasks can be assigned"); error.statusCode = 409; throw error; }
      if (housekeeperId !== null) {
        const housekeeper = await User.findOne({ _id: housekeeperId, status: "ACTIVE" }).populate({ path: "roleRef", select: "name isActive permissions", populate: { path: "permissions", select: "key isActive" } }).session(session);
        if (!housekeeper || !hasActivePermission(housekeeper, "housekeeping:start") || !hasActivePermission(housekeeper, "housekeeping:complete")) { const error = new Error("Active housekeeper not found"); error.statusCode = 404; throw error; }
      }
      task.assignedStaff = housekeeperId; await task.save({ session }); savedId = task._id;
    });
    const task = await taskPopulate(HousekeepingTask.findById(savedId)).lean();
    if (task?.assignedStaff) emitHousekeepingTaskAssigned(task);
    return task;
  } finally { await session.endSession(); }
};
export const createHousekeepingTask = async ({
  roomId,
  assignedStaff,
  reason,
  sourceReservation = null,
  session,
}) => {
  const taskNumber = await generateHousekeepingTaskNumber(session);
  let effectiveAssignedStaff = assignedStaff ?? null;
  if (effectiveAssignedStaff === null) {
    const room = await Room.findById(roomId).select("assignedHousekeeper").session(session || null).lean();
    effectiveAssignedStaff = room?.assignedHousekeeper || null;
  }
  const [task] = await HousekeepingTask.create(
    [
      {
        taskNumber,
        room: roomId,
        assignedStaff: effectiveAssignedStaff,
        reason: "CHECKOUT",
        sourceReservation,
        status: "PENDING",
      },
    ],
    { session },
  );
  return task;
};

export const startHousekeepingTask = async (taskId, actor) => {
  assertActivePermission(actor, "housekeeping:start");
  const session = await mongoose.startSession();

  try {
    let startedTaskId;

    await session.withTransaction(async () => {
      const task = await HousekeepingTask.findById(taskId).session(session);

      if (!task) {
        const error = new Error("Housekeeping task not found");

        error.statusCode = 404;
        throw error;
      }

      if (task.status !== "PENDING") {
        const error = new Error(
          `Housekeeping task cannot be started from ${task.status} status`,
        );

        error.statusCode = 409;
        throw error;
      }

      if (!task.assignedStaff) {
        const error = new Error(
          "Housekeeping task has no assigned housekeeper",
        );

        error.statusCode = 409;
        throw error;
      }

      assertTaskAccess(actor, task, "housekeeping:start");

      const updatedRoom = await Room.findOneAndUpdate(
        {
          _id: task.room,
          isActive: true,
          status: "DIRTY",
          maintenanceRequest: null,
        },
        {
          $set: {
            status: "CLEANING",
          },
        },
        {
          new: true,
          session,
        },
      );

      if (!updatedRoom) {
        const error = new Error("The room is not currently dirty");

        error.statusCode = 409;
        throw error;
      }

      task.status = "IN_PROGRESS";
      task.startedAt = new Date();
      task.startedBy = actorId(actor);

      await task.save({ session });

      startedTaskId = task._id;
    });

    const task = await HousekeepingTask.findById(startedTaskId)
      .populate("room")
      .populate("assignedStaff", "firstName lastName email role")
      .populate("startedBy", "firstName lastName email role");
    if (task) {
      emitHousekeepingTaskStarted(task);
    }
    return task;
  } finally {
    await session.endSession();
  }
};
export const completeHousekeepingTask = async (taskId, actor) => {
  assertActivePermission(actor, "housekeeping:complete");
  const session = await mongoose.startSession();
  try {
    let completedTaskID;

    await session.withTransaction(async () => {
      const task = await HousekeepingTask.findById(taskId).session(session);

      if (!task) {
        const error = new Error("Housekeeping task not found");

        error.statusCode = 404;
        throw error;
      }

      if (task.status !== "IN_PROGRESS") {
        const error = new Error(
          `Housekeeping task cannot be completed from ${task.status} status`,
        );

        error.statusCode = 409;
        throw error;
      }

      if (!task.assignedStaff) {
        const error = new Error(
          "Housekeeping task has no assigned housekeeper",
        );

        error.statusCode = 409;
        throw error;
      }

      assertTaskAccess(actor, task, "housekeeping:complete");

      const updatedRoom = await Room.findOneAndUpdate(
        {
          _id: task.room,
          isActive: true,
          status: "CLEANING",
          maintenanceRequest: null,
        },
        {
          $set: {
            status: "AVAILABLE",
          },
        },
        {
          new: true,
          session,
        },
      );

      if (!updatedRoom) {
        const error = new Error("The room is not currently dirty");

        error.statusCode = 409;
        throw error;
      }

      task.status = "COMPLETED";
      task.completedAt = new Date();
      task.completedBy = actorId(actor);

      await task.save({ session });

      completedTaskID = task._id;
    });

    const task = await HousekeepingTask.findById(completedTaskID)
      .populate("room")
      .populate("assignedStaff", "firstName lastName email role")
      .populate("completedBy", "firstName lastName email role");
    if (task) {
      emitHousekeepingTaskCompleted(task);
    }
    return task;
  } finally {
    await session.endSession();
  }
};
