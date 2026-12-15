import { getIO } from "../config/socket.js";

export const FEATURE_ROOM_PERMISSIONS = Object.freeze({
  reservations: "reservations:read",
  rooms: "rooms:read",
  housekeeping: "housekeeping:complete",
  maintenance: "maintenance:read",
  inventory: "inventory:items:read",
  restaurant: "restaurant:manage",
  kitchen: "kitchen:kots:read",
  folios: "folios:read",
  "group-reservations": "group-reservations:read",
});

export const featureRoom = (feature) => `feature:${feature}`;

export const emitFeatureEvent = (feature, event, payload) => {
  let io;
  try { io = getIO(); } catch (_error) { return false; }
  io.to(featureRoom(feature)).emit(`${feature}:${event}`, payload);
  return true;
};
