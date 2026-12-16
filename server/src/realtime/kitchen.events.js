import { getIO } from "../config/socket.js";
const emit = (event, payload) => {
  try {
    getIO().to("kitchen").emit(event, payload);
    return true;
  } catch (_error) {
    return false;
  }
};

export const emitKotCreated = (kot) => {
  emit("kot:created", kot);
};

export const emitKotAssigned = (kot) => {
  emit("kot:assigned", kot);
};

export const emitKotStarted = (kot) => {
  emit("kot:started", kot);
};

export const emitKotReady = (kot) => {
  emit("kot:ready", kot);
};

export const emitKotCancelled = (kot) => {
  emit("kot:cancelled", kot);
};
