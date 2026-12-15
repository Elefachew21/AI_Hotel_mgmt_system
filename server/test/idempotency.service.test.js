import crypto from "node:crypto";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import {
  executeIdempotently,
} from "../src/services/idempotency.service.js";

const IdempotencyRecord = mongoose.model("IdempotencyRecord");

const request = (key, userId = new mongoose.Types.ObjectId()) => ({
  user: { id: userId.toString() },
  get: (header) => header === "Idempotency-Key" ? key : undefined,
});

const run = (req, operation, payload, execute) =>
  executeIdempotently({ req, operation, payload, execute });

describe("central idempotency service baseline", () => {
  it("rejects a missing key", async () => {
    await expect(run(request(undefined), "test.missing", {}, async () => ({})))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects an overlong key", async () => {
    await expect(run(request("x".repeat(201)), "test.invalid-key", {}, async () => ({})))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it("executes the first request and persists its result", async () => {
    const result = await run(request("first"), "test.first", { value: 1 }, async () => ({
      statusCode: 201,
      body: { ok: true },
    }));

    expect(result.statusCode).toBe(201);
    await expect(IdempotencyRecord.findOne({ operation: "test.first" }))
      .resolves.toMatchObject({ status: "SUCCEEDED", responseStatus: 201 });
  });

  it("replays a sequential duplicate without executing twice", async () => {
    let executions = 0;
    const req = request("replay");
    const execute = async () => {
      executions += 1;
      return { statusCode: 200, body: { result: "stable" } };
    };

    const first = await run(req, "test.replay", { x: 1 }, execute);
    const second = await run(req, "test.replay", { x: 1 }, execute);

    expect(executions).toBe(1);
    expect(second).toMatchObject({ replay: true, statusCode: first.statusCode, body: first.body });
  });

  it("treats a new key as a new logical operation", async () => {
    let executions = 0;
    const execute = async () => {
      executions += 1;
      return { statusCode: 200, body: { executions } };
    };

    await run(request("operation-one"), "test.new-operation", { taskId: "task-1" }, execute);
    await run(request("operation-two"), "test.new-operation", { taskId: "task-1" }, execute);

    expect(executions).toBe(2);
  });

  it("rejects the same key with a different payload", async () => {
    const req = request("mismatch");
    await run(req, "test.mismatch", { x: 1 }, async () => ({ statusCode: 200, body: {} }));
    await expect(run(req, "test.mismatch", { x: 2 }, async () => ({ statusCode: 200, body: {} })))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it("allows only one concurrent claimant", async () => {
    let executions = 0;
    const req = request("concurrent");
    const execute = async () => {
      executions += 1;
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { statusCode: 200, body: { ok: true } };
    };

    const results = await Promise.allSettled([
      run(req, "test.concurrent", { x: 1 }, execute),
      run(req, "test.concurrent", { x: 1 }, execute),
    ]);

    expect(executions).toBe(1);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")[0].reason.statusCode).toBe(409);
  });

  it("supports failure followed by retry", async () => {
    const req = request("retry");
    await expect(run(req, "test.retry", { x: 1 }, async () => {
      throw Object.assign(new Error("temporary"), { statusCode: 503 });
    })).rejects.toMatchObject({ statusCode: 503 });

    const result = await run(req, "test.retry", { x: 1 }, async () => ({
      statusCode: 200,
      body: { recovered: true },
    }));
    expect(result.statusCode).toBe(200);
  });

  it("reclaims an expired processing record", async () => {
    const req = request("expired");
    await expect(run(req, "test.expired", { x: 1 }, async () => {
      throw new Error("initial failure");
    })).rejects.toThrow("initial failure");

    await IdempotencyRecord.updateOne(
      { operation: "test.expired" },
      { $set: { status: "PROCESSING", processingExpiresAt: new Date(Date.now() - 1000) } },
    );

    await expect(run(req, "test.expired", { x: 1 }, async () => ({
      statusCode: 200,
      body: { recovered: true },
    }))).resolves.toMatchObject({ statusCode: 200 });
  });

  it("keeps equivalent nested object ordering stable", async () => {
    const req = request("objects");
    await run(req, "test.objects", { a: { first: 1, second: 2 } }, async () => ({ statusCode: 200, body: {} }));
    await expect(run(req, "test.objects", { a: { second: 2, first: 1 } }, async () => ({ statusCode: 200, body: {} })))
      .resolves.toMatchObject({ replay: true });
  });

  it("distinguishes array ordering and null values", async () => {
    const req = request("arrays");
    await run(req, "test.arrays", { values: [1, 2], value: null }, async () => ({ statusCode: 200, body: {} }));
    await expect(run(req, "test.arrays", { values: [2, 1], value: null }, async () => ({ statusCode: 200, body: {} })))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it("distinguishes different Date values", async () => {
    const req = request("dates");
    await run(req, "test.dates", { at: new Date("2030-01-01") }, async () => ({ statusCode: 200, body: {} }));
    await expect(run(req, "test.dates", { at: new Date("2030-01-02") }, async () => ({ statusCode: 200, body: {} })))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it("treats equivalent Date objects as equivalent", async () => {
    const req = request("equivalent-dates");
    await run(req, "test.equivalent-dates", { at: new Date("2030-01-01T00:00:00.000Z") }, async () => ({ statusCode: 200, body: {} }));
    await expect(run(req, "test.equivalent-dates", { at: new Date("2030-01-01T00:00:00.000Z") }, async () => ({ statusCode: 200, body: {} })))
      .resolves.toMatchObject({ replay: true });
  });

  it("rejects invalid Date values consistently", async () => {
    await expect(run(request("invalid-date"), "test.invalid-date", { at: new Date("invalid") }, async () => ({ statusCode: 200, body: {} })))
      .rejects.toMatchObject({ statusCode: 400, message: "Invalid Date value in idempotency payload" });
  });

  it("distinguishes different ObjectIds", async () => {
    const req = request("objectids");
    await run(req, "test.objectids", { id: new mongoose.Types.ObjectId("000000000000000000000001") }, async () => ({ statusCode: 200, body: {} }));
    await expect(run(req, "test.objectids", { id: new mongoose.Types.ObjectId("000000000000000000000002") }, async () => ({ statusCode: 200, body: {} })))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it("stores a successful response for completion verification", async () => {
    const req = request("completion");
    await run(req, "test.completion", { x: 1 }, async () => ({ statusCode: 202, body: { accepted: true } }));
    const record = await IdempotencyRecord.findOne({ operation: "test.completion" }).lean();
    expect(record).toMatchObject({ status: "SUCCEEDED", responseStatus: 202, responseBody: { accepted: true } });
  });
});
