import express from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizePermission } from "../middleware/authorize.js";
import { validateParams } from "../middleware/validateParams.js";
import {
  listNotifications,
  markAllRead,
  markRead,
  unreadCount,
} from "../controllers/notification.controller.js";
import { notificationParamsSchema } from "../utils/validation/notification.validation.js";

const router = express.Router();

router.use(authenticate);

router.get("/", authorizePermission("notifications:read"), listNotifications);
router.get("/unread-count", authorizePermission("notifications:read"), unreadCount);
router.patch("/read-all", authorizePermission("notifications:mark-read"), markAllRead);
router.patch(
  "/:id/read",
  authorizePermission("notifications:mark-read"),
  validateParams(notificationParamsSchema),
  markRead,
);

export default router;
