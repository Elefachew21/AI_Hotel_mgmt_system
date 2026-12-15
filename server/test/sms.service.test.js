import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import SmsNotification from "../src/models/SmsNotification.js";
import { buildKotReadyMessage, normalizeEthiopianPhone, processSmsOutbox, queueKotReadySms, setSmsSenderForTests } from "../src/services/sms.service.js";

const id = () => new mongoose.Types.ObjectId();
const kot = (value = id()) => ({ _id: value, kotNumber: "KOT-TEST", table: { tableNumber: "T1" }, foodOrder: { orderNumber: "ORD-TEST" } });

describe("KOT READY SMS outbox", () => {
  beforeEach(async () => {
    await SmsNotification.deleteMany({});
    setSmsSenderForTests(async () => ({ provider: "TEST", messageId: "msg-test", requestId: "req-test", providerStatus: "queued" }));
  });

  it("normalizes supported Ethiopian mobile formats and rejects invalid numbers", () => {
    expect(normalizeEthiopianPhone("+251 911 234 567")).toBe("0911234567");
    expect(normalizeEthiopianPhone("0711234567")).toBe("0711234567");
    expect(normalizeEthiopianPhone("+12025550123")).toBeNull();
  });

  it("queues one SMS for a waiter and deduplicates repeated READY processing", async () => {
    const ticket = kot();
    const assignment = { waiter: id(), waiterPhone: "+251911234567" };
    await queueKotReadySms({ kot: ticket, assignment });
    await queueKotReadySms({ kot: ticket, assignment });
    expect(await SmsNotification.countDocuments()).toBe(1);
    expect((await SmsNotification.findOne()).status).toBe("QUEUED");
  });

  it("records missing assignment and phone without sending", async () => {
    const noWaiter = await queueKotReadySms({ kot: kot(), assignment: null });
    const noPhone = await queueKotReadySms({ kot: kot(), assignment: { waiter: id(), waiterPhone: "not-a-phone" } });
    expect(noWaiter.failureCode).toBe("NO_ASSIGNED_WAITER");
    expect(noPhone.failureCode).toBe("MISSING_OR_INVALID_PHONE");
  });

  it("marks provider success as sent and preserves the short operational message", async () => {
    const ticket = kot();
    await queueKotReadySms({ kot: ticket, assignment: { waiter: id(), waiterPhone: "0911234567" } });
    await processSmsOutbox();
    const stored = await SmsNotification.findOne();
    expect(stored.status).toBe("SENT");
    expect(stored.message).toBe(buildKotReadyMessage({ kotNumber: "KOT-TEST", tableNumber: "T1", orderNumber: "ORD-TEST" }));
  });

  it("retries a transient provider failure without creating a duplicate", async () => {
    let attempts = 0;
    setSmsSenderForTests(async () => {
      attempts += 1;
      if (attempts === 1) throw Object.assign(new Error("temporary provider outage"), { code: "TIMEOUT", retryable: true });
      return { provider: "TEST", messageId: "msg-retry", requestId: "req-retry", providerStatus: "queued" };
    });
    await queueKotReadySms({ kot: kot(), assignment: { waiter: id(), waiterPhone: "0911234567" } });
    await processSmsOutbox();
    let stored = await SmsNotification.findOne();
    expect(stored.status).toBe("FAILED");
    await SmsNotification.updateOne({ _id: stored._id }, { $set: { nextAttemptAt: new Date(Date.now() - 1) } });
    await processSmsOutbox();
    stored = await SmsNotification.findOne();
    expect(stored.status).toBe("SENT");
    expect(await SmsNotification.countDocuments()).toBe(1);
  });
});
