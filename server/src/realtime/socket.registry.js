const socketsByUser = new Map();

export const registerSocket = (userId, socket) => {
  const key = String(userId);
  const sockets = socketsByUser.get(key) || new Set();
  sockets.add(socket);
  socketsByUser.set(key, sockets);
};

export const unregisterSocket = (userId, socket) => {
  const key = String(userId);
  const sockets = socketsByUser.get(key);
  if (!sockets) return;
  sockets.delete(socket);
  if (sockets.size === 0) socketsByUser.delete(key);
};

export const invalidateUserSockets = (userId) => {
  const sockets = [...(socketsByUser.get(String(userId)) || [])];
  for (const socket of sockets) socket.disconnect(true);
  return sockets.length;
};

export const invalidateUsersSockets = (userIds) =>
  [...new Set(userIds.map(String))].reduce(
    (count, userId) => count + invalidateUserSockets(userId),
    0,
  );

export const registeredSocketCount = (userId) =>
  (userId === undefined
    ? [...socketsByUser.values()].reduce((count, sockets) => count + sockets.size, 0)
    : (socketsByUser.get(String(userId))?.size || 0));
