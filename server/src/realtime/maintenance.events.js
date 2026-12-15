import { getIO } from "../config/socket.js";

export const emitMaintenanceEvent = (event, payload, userIds = []) => {
  let io;
  try { io = getIO(); } catch (_error) { return false; }
  for (const id of new Set(userIds.filter(Boolean).map((value) => value.toString()))) {
    io.to(`user:${id}`).emit(`maintenance:${event}`, payload);
  }
  io.to("feature:maintenance").emit(`maintenance:${event}`, payload);
  return true;
};
