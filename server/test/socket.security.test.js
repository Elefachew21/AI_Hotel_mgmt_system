import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { io as createClient } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { initializeSocket } from "../src/config/socket.js";
import { generateAccessToken } from "../src/services/token.service.js";
import User from "../src/models/User.js";
import Role from "../src/models/Role.js";
import Permission from "../src/models/Permission.js";
import RefreshToken from "../src/models/RefreshToken.js";
import { invalidateUserSockets, registeredSocketCount } from "../src/realtime/socket.registry.js";
import { updateRolePermissions } from "../src/services/role.service.js";

let httpServer;
let io;
let serverUrl;

const connectClient = (token) => new Promise((resolve) => {
  const socket = createClient(serverUrl, {
    auth: token === undefined ? {} : { token },
    reconnection: false,
  });
  socket.once("connect", () => resolve({ socket }));
  socket.once("connect_error", (error) => resolve({ socket, error }));
});

const createUserToken = async (roleName, { revoked = false, permissions } = {}) => {
  const permissionKeys = permissions || {
    KITCHEN_STAFF: ["kitchen:kots:read"],
    HOUSEKEEPER: ["housekeeping:start"],
    MANAGER: ["housekeeping:read-all"],
    RECEPTIONIST: ["reservations:read"],
  }[roleName] || [];
  const permissionIds = await Promise.all(permissionKeys.map(async (key) => {
    const permission = await Permission.findOneAndUpdate(
      { key },
      { $set: { key, name: key, module: "Test", description: key, isActive: true } },
      { upsert: true, new: true },
    );
    return permission._id;
  }));
  const role = await Role.findOneAndUpdate(
    { name: roleName },
    {
      $set: { permissions: permissionIds, isActive: true },
      $setOnInsert: {
        name: roleName,
        displayName: roleName,
      },
    },
    { new: true, upsert: true },
  );
  const user = await User.create({
    firstName: "Socket",
    lastName: "Tester",
    email: `${roleName.toLowerCase()}-${Date.now()}-${Math.random()}@example.invalid`,
    passwordHash: "test-password-hash",
    role: roleName,
    roleRef: role._id,
    status: "ACTIVE",
    emailVerified: true,
  });
  const sessionId = `socket-session-${user._id}`;
  await RefreshToken.create({
    user: user._id,
    familyId: sessionId,
    tokenHash: `socket-refresh-${user._id}`,
    tokenVersion: 0,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    revokedAt: revoked ? new Date() : null,
  });
  return {
    user,
    token: generateAccessToken(user, sessionId),
  };
};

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

describe("Socket.IO authentication and room authorization", () => {
  it("accepts a valid active user session", async () => {
    const { token } = await createUserToken("KITCHEN_STAFF");
    const result = await connectClient(token);

    expect(result.error).toBeUndefined();
    expect(result.socket.connected).toBe(true);
    result.socket.disconnect();
  });

  it("rejects missing credentials", async () => {
    const result = await connectClient(undefined);

    expect(result.error?.message).toBe("Authentication required");
    result.socket.close();
  });

  it("rejects invalid credentials", async () => {
    const result = await connectClient("not-a-valid-token");

    expect(result.error?.message).toBe("Invalid or expired token");
    result.socket.close();
  });

  it("rejects an expired token", async () => {
    const { user } = await createUserToken("RECEPTIONIST");
    const keyPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../keys/private.pem");
    const privateKey = fs.readFileSync(keyPath, "utf8");
    const token = jwt.sign(
      { sub: user._id.toString(), role: user.role, tokenVersion: 0, sessionId: `expired-${user._id}` },
      privateKey,
      { algorithm: "RS256", expiresIn: -1, issuer: "getheva-api", audience: "getheva-client" },
    );
    const result = await connectClient(token);

    expect(result.error?.message).toBe("Invalid or expired token");
    result.socket.close();
  });

  it("rejects a revoked session", async () => {
    const { token } = await createUserToken("RECEPTIONIST", { revoked: true });
    const result = await connectClient(token);

    expect(result.error?.message).toBe("Invalid or expired token");
    result.socket.close();
  });

  it("allows kitchen staff to join the kitchen room", async () => {
    const { token } = await createUserToken("KITCHEN_STAFF");
    const { socket, error } = await connectClient(token);
    expect(error).toBeUndefined();

    const acknowledgement = await new Promise((resolve) => socket.emit("kitchen:join", resolve));
    expect(acknowledgement).toEqual({ ok: true, room: "kitchen" });
    expect(io.sockets.sockets.get(socket.id).rooms.has("kitchen")).toBe(true);
    socket.disconnect();
  });

  it("rejects unauthorized kitchen room joins", async () => {
    const { token } = await createUserToken("RECEPTIONIST");
    const { socket, error } = await connectClient(token);
    expect(error).toBeUndefined();

    const acknowledgement = await new Promise((resolve) => socket.emit("kitchen:join", resolve));
    expect(acknowledgement).toEqual({ ok: false, error: "Not authorized" });
    expect(io.sockets.sockets.get(socket.id).rooms.has("kitchen")).toBe(false);
    socket.disconnect();
  });

  it("allows a housekeeper to use only their own room", async () => {
    const { token, user } = await createUserToken("HOUSEKEEPER");
    const { socket, error } = await connectClient(token);
    expect(error).toBeUndefined();

    expect(io.sockets.sockets.get(socket.id).rooms.has(`housekeeper:${user._id}`)).toBe(true);
    const rejected = await new Promise((resolve) => socket.emit("housekeeping:join", "someone-else", resolve));
    expect(rejected).toEqual({ ok: false, error: "Not authorized" });
    socket.disconnect();
  });

  it("allows managers to inspect an authorized housekeeper room", async () => {
    const housekeeper = await createUserToken("HOUSEKEEPER");
    const manager = await createUserToken("MANAGER");
    const { socket, error } = await connectClient(manager.token);
    expect(error).toBeUndefined();

    const acknowledgement = await new Promise((resolve) => socket.emit("housekeeping:join", housekeeper.user._id.toString(), resolve));
    expect(acknowledgement).toEqual({ ok: true, room: `housekeeper:${housekeeper.user._id}` });
    expect(io.sockets.sockets.get(socket.id).rooms.has(`housekeeper:${housekeeper.user._id}`)).toBe(true);
    socket.disconnect();
  });

  it("uses the dedicated permission for cross-housekeeper access", async () => {
    const housekeeper = await createUserToken("HOUSEKEEPER");
    const allowed = await createUserToken("CUSTOM_HOUSEKEEPING_MANAGER", { permissions: ["housekeeping:read-all"] });
    const denied = await createUserToken("CUSTOM_HOUSEKEEPING_WORKER", { permissions: ["housekeeping:complete"] });
    const allowedClient = await connectClient(allowed.token);
    const deniedClient = await connectClient(denied.token);

    const allowedAck = await new Promise((resolve) => allowedClient.socket.emit("housekeeping:join", housekeeper.user._id.toString(), resolve));
    const deniedAck = await new Promise((resolve) => deniedClient.socket.emit("housekeeping:join", housekeeper.user._id.toString(), resolve));
    expect(allowedAck).toEqual({ ok: true, room: `housekeeper:${housekeeper.user._id}` });
    expect(deniedAck).toEqual({ ok: false, error: "Not authorized" });
    allowedClient.socket.disconnect();
    deniedClient.socket.disconnect();
  });

  it("disconnects registered sockets when a user's authorization is invalidated", async () => {
    const { user, token } = await createUserToken("RECEPTIONIST");
    const { socket, error } = await connectClient(token);
    expect(error).toBeUndefined();
    expect(registeredSocketCount(user._id)).toBe(1);

    const disconnected = new Promise((resolve) => socket.once("disconnect", resolve));
    invalidateUserSockets(user._id);
    await disconnected;
    expect(registeredSocketCount(user._id)).toBe(0);
  });

  it("invalidates affected sockets after a role permission update commits", async () => {
    const target = await createUserToken("ROLE_TARGET", { permissions: ["reservations:read"] });
    const admin = await createUserToken("SUPER_ADMIN");
    const { socket, error } = await connectClient(target.token);
    expect(error).toBeUndefined();
    expect(registeredSocketCount(target.user._id)).toBe(1);

    const disconnected = new Promise((resolve) => socket.once("disconnect", resolve));
    await updateRolePermissions({
      actorId: admin.user._id,
      roleId: target.user.roleRef,
      permissionIds: [],
    });
    await disconnected;
    expect(registeredSocketCount(target.user._id)).toBe(0);
  });

  it("does not authorize a room with an inactive permission", async () => {
    const permission = await Permission.findOneAndUpdate(
      { key: "housekeeping:read-all" },
      { $set: { key: "housekeeping:read-all", name: "housekeeping:read-all", module: "Test", description: "test", isActive: false } },
      { upsert: true, new: true },
    );
    const role = await Role.create({ name: `INACTIVE_PERMISSION_${new mongoose.Types.ObjectId()}`, displayName: "Inactive permission", permissions: [permission._id], isActive: true });
    const user = await User.create({ firstName: "Inactive", lastName: "Permission", email: `inactive-${new mongoose.Types.ObjectId()}@example.invalid`, passwordHash: "test", role: role.name, roleRef: role._id, status: "ACTIVE", emailVerified: true });
    const familyId = `inactive-permission-${user._id}`;
    await RefreshToken.create({ user: user._id, familyId, tokenHash: `inactive-refresh-${user._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
    const { socket, error } = await connectClient(generateAccessToken(user, familyId));
    expect(error).toBeUndefined();
    const acknowledgement = await new Promise((resolve) => socket.emit("housekeeping:join", new mongoose.Types.ObjectId().toString(), resolve));
    expect(acknowledgement).toEqual({ ok: false, error: "Not authorized" });
    socket.disconnect();
  });

  it("uses permission-based feature rooms", async () => {
    const receptionist = await createUserToken("RECEPTIONIST");
    const kitchen = await createUserToken("KITCHEN_STAFF");
    const allowed = await connectClient(receptionist.token);
    const denied = await connectClient(kitchen.token);

    const allowedJoin = await new Promise((resolve) => allowed.socket.emit("feature:join", "reservations", resolve));
    const deniedJoin = await new Promise((resolve) => denied.socket.emit("feature:join", "reservations", resolve));
    expect(allowedJoin).toEqual({ ok: true, room: "feature:reservations" });
    expect(deniedJoin).toEqual({ ok: false, error: "Not authorized" });
    allowed.socket.disconnect();
    denied.socket.disconnect();
  });
});
