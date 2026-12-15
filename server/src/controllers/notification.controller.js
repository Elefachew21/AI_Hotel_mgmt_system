import {
  countUnreadNotifications,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../services/notification.service.js";

export const listNotifications = async (req, res, next) => {
  try {
    const result = await getNotifications(req.user.id, req.query);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
};

export const unreadCount = async (req, res, next) => {
  try {
    const count = await countUnreadNotifications(req.user.id);
    return res
      .status(200)
      .json({ success: true, data: { unreadCount: count } });
  } catch (error) {
    return next(error);
  }
};

export const markRead = async (req, res, next) => {
  try {
    const notification = await markNotificationRead(req.user.id, req.params.id);
    return res.status(200).json({ success: true, data: { notification } });
  } catch (error) {
    return next(error);
  }
};

export const markAllRead = async (req, res, next) => {
  try {
    const result = await markAllNotificationsRead(req.user.id);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
};
