import mongoose from "mongoose";
import logger from "./logger.js";

const asPositiveNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const connectionOptions = {
  serverSelectionTimeoutMS: asPositiveNumber(process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS, 5000),
  connectTimeoutMS: asPositiveNumber(process.env.MONGO_CONNECT_TIMEOUT_MS, 5000),
  socketTimeoutMS: asPositiveNumber(process.env.MONGO_SOCKET_TIMEOUT_MS, 30000),
};

let listenersAttached = false;

const attachConnectionListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on("connected", () => logger.info("MongoDB connection established"));
  mongoose.connection.on("reconnected", () => logger.info("MongoDB connection re-established"));
  mongoose.connection.on("disconnected", () => logger.warn("MongoDB connection lost; requests will be rejected until it recovers"));
  mongoose.connection.on("error", (error) => logger.error({ error }, "MongoDB connection error"));
};

export const isDatabaseReady = () => mongoose.connection.readyState === 1;

const connectDB = async () => {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is not configured.");
    }

    attachConnectionListeners();
    await mongoose.connect(process.env.MONGO_URI, connectionOptions);

    console.log("MongoDB connected successfully");
    console.log(`Database: ${mongoose.connection.name}`);
    console.log(
      `Replica set: ${mongoose.connection.client.options.replicaSet || "Not configured"}`,
    );
  } catch (error) {
    logger.error({ error }, "MongoDB connection failed");
    throw error;
  }
};

export default connectDB;
