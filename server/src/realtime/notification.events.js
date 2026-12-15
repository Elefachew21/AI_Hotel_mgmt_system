import { getIO } from "../config/socket.js";

const toNotificationPayload = (notification) => ({
  _id: notification._id,
  type: notification.type,
  title: notification.title,
  message: notification.message,
  resourceType: notification.resourceType,
  resourceId: notification.resourceId,
  eventId: notification.eventId,
  isRead: notification.isRead,
  createdAt: notification.createdAt,
});

export const emitNotificationCreated = (notification) => {
  getIO()
    .to(`user:${notification.recipient.toString()}`)
    .emit("notification:created", toNotificationPayload(notification));
};

export { toNotificationPayload };
