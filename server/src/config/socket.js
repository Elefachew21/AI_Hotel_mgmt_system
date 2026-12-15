import { Server } from "socket.io";
import { authenticate } from "../middleware/authenticate.js";
import { hasActivePermission } from "../services/permission.service.js";
import { FEATURE_ROOM_PERMISSIONS, featureRoom } from "../realtime/feature.events.js";
import { registerSocket, unregisterSocket } from "../realtime/socket.registry.js";

let io;

export const initializeSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || "http://localhost:5173"
    }
  });

  io.use(async (socket, next) => {
    const authToken = socket.handshake.auth?.token;
    const headerToken = socket.handshake.headers?.authorization;
    const authorization = typeof authToken === "string" && authToken
      ? authToken.startsWith("Bearer ") ? authToken : `Bearer ${authToken}`
      : headerToken;

    if (!authorization) {
      return next(new Error("Authentication required"));
    }

    let completed = false;
    const req = { headers: { authorization } };
    const res = {
      status() {
        return this;
      },
      json() {
        completed = true;
        return this;
      },
    };

    await authenticate(req, res, () => {
      completed = true;
    });

    if (!completed || !req.user) {
      return next(new Error("Invalid or expired token"));
    }

    socket.data.user = req.user;
    return next();
  });

  io.on("connection", (socket) => {
    const user = socket.data.user;
    console.log(`Socket connected: ${socket.id}`);
    registerSocket(user.id, socket);

    socket.join(`user:${user.id}`);

    const featurePermissions = Object.fromEntries(
      Object.entries(FEATURE_ROOM_PERMISSIONS).map(([feature, permission]) => [
        feature,
        hasActivePermission(user, permission),
      ]),
    );

    const canAccessKitchen = hasActivePermission(user, "kitchen:kots:read");
    const canManageHousekeeping = hasActivePermission(user, "housekeeping:read-all");
    const canWorkHousekeeping = hasActivePermission(user, "housekeeping:start");

    if (canWorkHousekeeping) {
      socket.join(`housekeeper:${user.id}`);
    }
    //===================
    // KITCHEN
    //===================
    socket.on("kitchen:join", (ack) => {
      if (!canAccessKitchen) {
        return typeof ack === "function" && ack({ ok: false, error: "Not authorized" });
      }
      socket.join("kitchen");
      if (typeof ack === "function") ack({ ok: true, room: "kitchen" });
      console.log(
        `Socket ${socket.id} joined kitchen room`
      );
    });
   

    socket.on("kitchen:leave", (ack) => {
      socket.leave("kitchen");
      if (typeof ack === "function") ack({ ok: true, room: "kitchen" });
      console.log(
        `Socket ${socket.id} left kitchen room`
      );
    });

    socket.on("feature:join", (feature, ack) => {
      if (!featurePermissions[feature]) {
        return typeof ack === "function" && ack({ ok: false, error: "Not authorized" });
      }
      const room = featureRoom(feature);
      socket.join(room);
      if (typeof ack === "function") ack({ ok: true, room });
    });

    socket.on("feature:leave", (feature, ack) => {
      if (!featurePermissions[feature]) {
        return typeof ack === "function" && ack({ ok: false, error: "Not authorized" });
      }
      const room = featureRoom(feature);
      socket.leave(room);
      if (typeof ack === "function") ack({ ok: true, room });
    });
   
//===================
// HOUSEKEEPING
//===================

socket.on("housekeeping:join", (housekeeperId, ack) => {
  const allowed = canManageHousekeeping || (canWorkHousekeeping && housekeeperId === user.id);
  if (!allowed) {
    return typeof ack === "function" && ack({ ok: false, error: "Not authorized" });
  }
  const roomName = `housekeeper:${housekeeperId}`;

  socket.join(roomName);
  if (typeof ack === "function") ack({ ok: true, room: roomName });

  console.log(`Socket ${socket.id} joined ${roomName}`);
});

socket.on("housekeeping:leave", (housekeeperId, ack) => {
  const allowed = canManageHousekeeping || (canWorkHousekeeping && housekeeperId === user.id);
  if (!allowed) {
    return typeof ack === "function" && ack({ ok: false, error: "Not authorized" });
  }
  const roomName = `housekeeper:${housekeeperId}`;

  socket.leave(roomName);
  if (typeof ack === "function") ack({ ok: true, room: roomName });

  console.log(`Socket ${socket.id} left ${roomName}`);
});


    //===================
    // Disconnect
    //===================
    socket.on("disconnect", () => {
      unregisterSocket(user.id, socket);
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });

  return io;
};

export const getIO = () => {
  if (!io) {
    throw new Error("Socket.IO has not been initialized");
  }

  return io;
};
