import http from "node:http";
import mongoose from "mongoose";
import { io as createClient } from "socket.io-client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../src/app.js";
import { initializeSocket } from "../src/config/socket.js";
import { generateAccessToken } from "../src/services/token.service.js";
import {
  countUnreadNotifications,
  createNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../src/services/notification.service.js";

import User from "../src/models/User.js";
import Role from "../src/models/Role.js";
import Permission from "../src/models/Permission.js";
import RefreshToken from "../src/models/RefreshToken.js";
import Notification from "../src/models/Notification.js";

let httpServer;
let io;
let serverUrl;

const createUser = async (label = "user", withPermissions = false) => {
  let role;
  if (withPermissions) {
    const read = await Permission.findOneAndUpdate(
      { key: "notifications:read" },
      { $set: { key: "notifications:read", name: "Read notifications", module: "Notifications", description: "Read notifications", isActive: true } },
      { upsert: true, new: true },
    );
    const markRead = await Permission.findOneAndUpdate(
      { key: "notifications:mark-read" },
      { $set: { key: "notifications:mark-read", name: "Mark notifications read", module: "Notifications", description: "Mark notifications read", isActive: true } },
      { upsert: true, new: true },
    );
    role = await Role.create({
      name: `NOTIFY_${Date.now()}_${Math.random()}`,
      displayName: "Notification test role",
      permissions: [read._id, markRead._id],
      isActive: true,
    });
  } else {
    role = await Role.create({
      name: `USER_${Date.now()}_${Math.random()}`,
      displayName: "Notification user role",
      permissions: [],
      isActive: true,
    });
  }

  const user = await User.create({
    firstName: "Notification",
    lastName: label,
    email: `${label}-${Date.now()}-${Math.random()}@example.invalid`,
    passwordHash: "test-password-hash",
    role: role.name,
    roleRef: role._id,
    status: "ACTIVE",
    emailVerified: true,
  });

  const sessionId = `notification-session-${user._id}`;
  await RefreshToken.create({
    user: user._id,
    familyId: sessionId,
    tokenHash: `notification-refresh-${user._id}`,
    tokenVersion: 0,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });

  return { user, token: generateAccessToken(user, sessionId) };
};

const notificationInput = (recipient, suffix = Date.now()) => ({
  recipient: recipient._id,
  type: "MAINTENANCE_TEST",
  title: "Test notification",
  message: "A test event occurred",
  resourceType: "TestResource",
  resourceId: `resource-${suffix}`,
  eventId: `event-${suffix}`,
  deduplicationKey: `dedupe-${suffix}`,
});

const connectClient = (token) => new Promise((resolve, reject) => {
  const socket = createClient(serverUrl, { auth: { token }, reconnection: false });
  socket.once("connect", () => resolve(socket));
  socket.once("connect_error", reject);
});

beforeAll(async () => {
  httpServer = http.createServer();
  io = initializeSocket(httpServer);
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  serverUrl = `http://127.0.0.1:${httpServer.address().port}`;
});

afterAll(async () => {
  io?.close();
  await new Promise((resolve) => httpServer.close(resolve));
});

describe("notification service", () => {
  it("creates and persists a notification", async () => {
    const { user } = await createUser("create");
    const notification = await createNotification(notificationInput(user));

    expect(notification.recipient.toString()).toBe(user._id.toString());
    expect(await Notification.exists({ _id: notification._id })).toBeTruthy();
  });

  it("suppresses duplicate events and returns the original notification", async () => {
    const { user } = await createUser("duplicate");
    const input = notificationInput(user, "duplicate");
    const first = await createNotification(input);
    const second = await createNotification(input);

    expect(second._id.toString()).toBe(first._id.toString());
    expect(await Notification.countDocuments({ recipient: user._id })).toBe(1);
  });

  it("prevents one recipient from reading another recipient's notifications", async () => {
    const firstUser = await createUser("owner");
    const otherUser = await createUser("other");
    const notification = await createNotification(notificationInput(firstUser.user, "privacy"));

    const otherNotifications = await getNotifications(otherUser.user._id);
    await expect(markNotificationRead(otherUser.user._id, notification._id))
      .rejects.toMatchObject({ statusCode: 404 });

    expect(otherNotifications.pagination.total).toBe(0);
  });

  it("supports pagination and unread counts", async () => {
    const { user } = await createUser("pagination");
    for (let index = 0; index < 3; index += 1) {
      await createNotification(notificationInput(user, `page-${index}`));
    }

    const page = await getNotifications(user._id, { page: 2, limit: 2 });
    expect(page.notifications).toHaveLength(1);
    expect(page.pagination).toMatchObject({ page: 2, limit: 2, total: 3, pages: 2 });
    expect(await countUnreadNotifications(user._id)).toBe(3);
  });

  it("marks one notification read and makes repeated marking idempotent", async () => {
    const { user } = await createUser("read-one");
    const notification = await createNotification(notificationInput(user, "read-one"));
    const first = await markNotificationRead(user._id, notification._id);
    const readAt = first.readAt;
    const second = await markNotificationRead(user._id, notification._id);

    expect(first.isRead).toBe(true);
    expect(second.isRead).toBe(true);
    expect(second.readAt.getTime()).toBe(readAt.getTime());
    expect(await countUnreadNotifications(user._id)).toBe(0);
  });

  it("marks all notifications read", async () => {
    const { user } = await createUser("read-all");
    await createNotification(notificationInput(user, "read-all-1"));
    await createNotification(notificationInput(user, "read-all-2"));

    await expect(markAllNotificationsRead(user._id)).resolves.toMatchObject({ markedCount: 2 });
    expect(await countUnreadNotifications(user._id)).toBe(0);
  });

  it("marks only the recipient's unread notifications and is safe to repeat", async () => {
    const owner = await createUser("read-all-owner");
    const other = await createUser("read-all-other");
    const ownerUnread = await createNotification(notificationInput(owner.user, "owner-unread"));
    const ownerAlreadyRead = await createNotification(notificationInput(owner.user, "owner-read"));
    await markNotificationRead(owner.user._id, ownerAlreadyRead._id);
    const otherUnread = await createNotification(notificationInput(other.user, "other-unread"));

    await expect(markAllNotificationsRead(owner.user._id)).resolves.toMatchObject({ markedCount: 1 });
    await expect(markAllNotificationsRead(owner.user._id)).resolves.toMatchObject({ markedCount: 0 });

    expect((await Notification.findById(ownerUnread._id)).isRead).toBe(true);
    expect((await Notification.findById(ownerAlreadyRead._id)).isRead).toBe(true);
    expect((await Notification.findById(otherUnread._id)).isRead).toBe(false);
    expect(await countUnreadNotifications(other.user._id)).toBe(1);
  });

  it("emits only after persistence and omits the recipient from the payload", async () => {
    const { user, token } = await createUser("socket");
    const socket = await connectClient(token);
    const eventReceived = new Promise((resolve) => socket.once("notification:created", resolve));
    const notification = await createNotification(notificationInput(user, "socket"));
    const event = await eventReceived;

    expect(await Notification.exists({ _id: notification._id })).toBeTruthy();
    expect(event).toMatchObject({ _id: notification._id.toString(), eventId: "event-socket" });
    expect(event.recipient).toBeUndefined();
    socket.disconnect();
  });

  it("does not emit when persistence fails", async () => {
    const { user, token } = await createUser("failed-event");
    const socket = await connectClient(token);
    let emitted = false;
    socket.once("notification:created", () => { emitted = true; });

    await expect(createNotification(notificationInput({ _id: new mongoose.Types.ObjectId() }, "invalid-recipient")))
      .rejects.toMatchObject({ statusCode: 404 });
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(emitted).toBe(false);
    socket.disconnect();
  });
});

describe("notification HTTP API", () => {
  it("enforces authentication, ownership and notification permissions", async () => {
    const owner = await createUser("http-owner", true);
    const other = await createUser("http-other", true);
    const notification = await createNotification(notificationInput(owner.user, "http"));

    const list = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${owner.token}`);
    const unread = await request(app)
      .get("/api/notifications/unread-count")
      .set("Authorization", `Bearer ${owner.token}`);
    const marked = await request(app)
      .patch(`/api/notifications/${notification._id}/read`)
      .set("Authorization", `Bearer ${owner.token}`);
    const forbiddenOwnerAccess = await request(app)
      .patch(`/api/notifications/${notification._id}/read`)
      .set("Authorization", `Bearer ${other.token}`);
    const markAll = await request(app)
      .patch("/api/notifications/read-all")
      .set("Authorization", `Bearer ${owner.token}`);
    const forbiddenMarkAll = await request(app)
      .patch("/api/notifications/read-all")
      .set("Authorization", `Bearer ${other.token}`);
    const unauthorized = await createUser("http-unauthorized", false);
    const unauthorizedMarkAll = await request(app)
      .patch("/api/notifications/read-all")
      .set("Authorization", `Bearer ${unauthorized.token}`);

    expect(list.status).toBe(200);
    expect(list.body.data.pagination.total).toBe(1);
    expect(unread.body.data.unreadCount).toBe(1);
    expect(marked.status).toBe(200);
    expect(forbiddenOwnerAccess.status).toBe(404);
    expect(markAll.status).toBe(200);
    expect(forbiddenMarkAll.status).toBe(200);
    expect(unauthorizedMarkAll.status).toBe(403);
  });
});
