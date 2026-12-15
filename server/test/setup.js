import "dotenv/config";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const sourceUri = process.env.MONGO_URI;
if (!sourceUri) {
  throw new Error("MONGO_URI is required to derive an isolated test database");
}

const sourceUrl = new URL(sourceUri);
const sourceDatabase = decodeURIComponent(sourceUrl.pathname.replace(/^\//, ""));
const testDatabase = `GetEva_Hotel_Test_${process.pid}_${Date.now()}`;

if (!testDatabase.startsWith("GetEva_Hotel_Test_") || testDatabase === sourceDatabase) {
  throw new Error("Refusing to use a non-isolated test database");
}

const testUrl = new URL(sourceUrl);
testUrl.pathname = `/${testDatabase}`;
process.env.MONGO_URI = testUrl.toString();
process.env.NODE_ENV = "test";

const modelsDirectory = path.dirname(fileURLToPath(import.meta.url)).replace(/\\test$/, "\\src\\models");

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URI);

  if (mongoose.connection.name !== testDatabase) {
    throw new Error(`Refusing unexpected database: ${mongoose.connection.name}`);
  }

  const replicaSet = mongoose.connection.getClient().options.replicaSet;
  if (!replicaSet) {
    throw new Error("Idempotency tests require a MongoDB replica set");
  }

  const files = await fs.readdir(modelsDirectory);
  await Promise.all(
    files
      .filter((file) => file.endsWith(".js"))
      .map((file) => import(path.join(modelsDirectory, file))),
  );
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

beforeEach(async () => {
  process.env.MEDIA_PROVIDER ||= "local";
  await mongoose.models.IdempotencyRecord.deleteMany({});
});

afterAll(async () => {
  if (mongoose.connection.name !== testDatabase) {
    throw new Error("Refusing to clean a non-test database");
  }
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

export { testDatabase };
