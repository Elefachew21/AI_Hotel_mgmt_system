import mongoose from "mongoose";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import logger from "../config/logger.js";
import { emitNotificationCreated } from "../realtime/notification.events.js";

const createServiceError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const assertActiveRecipient = async (recipient) => {
  if (!mongoose.isValidObjectId(recipient)) {
    throw createServiceError("Notification recipient is invalid", 400);
  }

  const user = await User.findOne({ _id: recipient, status: "ACTIVE" }).select("_id");
  if (!user) {
    throw createServiceError("Notification recipient is not active", 404);
  }
};

const findDuplicate = async ({ recipient, eventId, deduplicationKey }) => {
  const filters = [{ recipient, eventId }];
  if (deduplicationKey) filters.push({ recipient, deduplicationKey });
  return Notification.findOne({ $or: filters });
};

export const createNotification = async ({
  recipient,
  type,
  title,
  message,
  resourceType = null,
  resourceId = null,
  eventId,
  deduplicationKey = null,
}) => {
  await assertActiveRecipient(recipient);

  const existing = await findDuplicate({ recipient, eventId, deduplicationKey });
  if (existing) return existing;

  try {
    const [notification] = await Notification.create([
      {
        recipient,
        type,
        title,
        message,
        resourceType,
        resourceId: resourceId === null ? null : String(resourceId),
        eventId,
        deduplicationKey,
      },
    ]);

    // Persistence is authoritative. Socket delivery is best-effort so an
    // offline user can retrieve the notification later.
    try {
      emitNotificationCreated(notification);
    } catch (error) {
      logger.warn({ err: error, notificationId: notification._id }, "Notification socket delivery unavailable");
    }

    return notification;
  } catch (error) {
    if (error?.code === 11000) {
      const duplicate = await findDuplicate({ recipient, eventId, deduplicationKey });
      if (duplicate) return duplicate;
    }
    throw error;
  }
};

export const getNotifications = async (recipient, { page = 1, limit = 20 } = {}) => {
  const normalizedPage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const normalizedLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 100);
  const skip = (normalizedPage - 1) * normalizedLimit;
  const filter = { recipient };

  const [notifications, total] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(normalizedLimit)
      .lean(),
    Notification.countDocuments(filter),
  ]);

  return {
    notifications,
    pagination: {
      page: normalizedPage,
      limit: normalizedLimit,
      total,
      pages: Math.ceil(total / normalizedLimit),
    },
  };
};

export const countUnreadNotifications = async (recipient) =>
  Notification.countDocuments({ recipient, isRead: false });

export const markNotificationRead = async (recipient, notificationId) => {
  if (!mongoose.isValidObjectId(notificationId)) {
    throw createServiceError("Notification ID is invalid", 400);
  }

  const notification = await Notification.findOne({
    _id: notificationId,
    recipient,
  });
  if (!notification) {
    throw createServiceError("Notification not found", 404);
  }

  if (!notification.isRead) {
    notification.isRead = true;
    notification.readAt = new Date();
    await notification.save();
  }

  return notification;
};

export const markAllNotificationsRead = async (recipient) => {
  const readAt = new Date();
  const result = await Notification.updateMany(
    { recipient, isRead: false },
    { $set: { isRead: true, readAt } },
  );

  return { markedCount: result.modifiedCount };
};
