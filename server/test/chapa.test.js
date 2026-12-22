import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import mongoose from "mongoose";
import { beforeAll, describe, expect, it, vi } from "vitest";

const execFileAsync = promisify(execFile);

process.env.CHAPA_SECRET_KEY = "CHAPA_TEST_mock-key";
process.env.CHAPA_WEBHOOK_SECRET = "webhook-test-secret";
process.env.CHAPA_ENV = "test";
process.env.CHAPA_CALLBACK_URL = "https://public.example.test/api/payments/chapa/callback";
process.env.CHAPA_FRONTEND_RETURN_URL = "http://localhost:5173/payment/chapa/return";

let initializeChapaPayment;
let verifyChapaPayment;
let extractProviderTransactionReference;
let verifyWebhookSignature;
let initializeChapa;
let verifyChapaAttempt;
let processChapaWebhook;
let normalizeChapaPhone;

beforeAll(async () => {
  ({ initializeChapaPayment, verifyChapaPayment, extractProviderTransactionReference } = await import("../src/services/chapa.provider.js"));
  ({ verifyWebhookSignature, initializeChapa, verifyChapaAttempt, processChapaWebhook, normalizeChapaPhone } = await import("../src/services/chapa.service.js"));
});

const createVerificationAttempt = async ({ suffix = "STATUS", withCharge = false } = {}) => {
  const Customer = mongoose.model("Customer");
  const Folio = mongoose.model("Folio");
  const FolioItem = mongoose.model("FolioItem");
  const Attempt = mongoose.model("ChapaPaymentAttempt");
  const Reservation = mongoose.model("Reservation");
  const customer = await Customer.create({ firstName: "Status", lastName: "Payer", email: `${suffix}-${new mongoose.Types.ObjectId()}@example.invalid` });
  const reservation = await Reservation.create({ customer: customer._id, room: new mongoose.Types.ObjectId(), checkInDate: new Date("2040-01-01"), checkOutDate: new Date("2040-01-02"), numberOfGuests: 1, pricePerNight: 10, totalAmount: 10, status: "CHECKED_IN" });
  const folio = await Folio.create({ reservation: reservation._id, customer: customer._id });
  if (withCharge) await FolioItem.create({ folio: folio._id, type: "SERVICE", description: "Status verification charge", quantity: 1, unitPrice: 10, total: 10, sourceType: "MANUAL" });
  return Attempt.create({
    folio: folio._id,
    initiatedBy: new mongoose.Types.ObjectId(),
    merchantReference: `CHP${suffix}${new mongoose.Types.ObjectId().toString().slice(-8)}`.slice(0, 20),
    amount: 10,
    amountMinor: 1000,
    currency: "ETB",
    environment: "test",
    status: "PENDING",
    idempotencyScope: `status-${suffix}-${new mongoose.Types.ObjectId()}`,
    idempotencyKeyHash: new mongoose.Types.ObjectId().toString(),
    idempotencyRequestHash: "status-payload",
  });
};

const verificationResponse = (attempt, status, reference = `CHAPA-${attempt.merchantReference}`) => ({
  ok: true,
  status: 200,
  json: async () => ({ status: "success", data: { status, amount: "10.00", currency: "ETB", tx_ref: attempt.merchantReference, reference, mode: "test" } }),
});

describe("Chapa provider security", () => {
  it("normalizes Ethiopian customer phones to Chapa's accepted format", () => {
    expect(normalizeChapaPhone("+251 91 234 5678")).toBe("0912345678");
    expect(normalizeChapaPhone("251912345678")).toBe("0912345678");
    expect(normalizeChapaPhone("0912345678")).toBe("0912345678");
    expect(normalizeChapaPhone("not-a-phone")).toBeNull();
  });

  it("preserves the exact merchant reference and never treats ref_id as tx_ref", () => {
    expect(extractProviderTransactionReference({ data: { tx_ref: "CHPmX7t7a8wad2e828b", ref_id: "APaGAoeoEKccc" } })).toBe("CHPmX7t7a8wad2e828b");
    expect(extractProviderTransactionReference({ data: { ref_id: "APaGAoeoEKccc" } })).toBeNull();
  });

  it("initializes Hosted Checkout without exposing the private key", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "success", data: { checkout_url: "https://checkout.example.test/session" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await initializeChapaPayment({
      amount: 100,
      merchantReference: "CHPtest123",
      customer: { first_name: "Test", last_name: "Guest", email: "guest@example.test", phone_number: "0912345678" },
      meta: { folio_id: "folio-id" },
    });

    expect(response.data.checkout_url).toContain("checkout.example.test");
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.chapa.co/v1/transaction/initialize");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer CHAPA_TEST_mock-key");
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload).toMatchObject({ amount: 100, currency: "ETB", tx_ref: "CHPtest123", email: "guest@example.test", first_name: "Test", last_name: "Guest", phone_number: "0912345678", callback_url: "https://public.example.test/api/payments/chapa/callback", return_url: "http://localhost:5173/payment/chapa/return?reference=CHPtest123" });
    expect(payload.customer).toBeUndefined();
    expect(payload.merchant_reference).toBeUndefined();
    expect(JSON.stringify(fetchMock.mock.calls[0][1].body)).not.toContain("webhook-test-secret");
    vi.unstubAllGlobals();
  });

  it("validates the exact raw webhook body with HMAC-SHA256", () => {
    const rawBody = Buffer.from('{"webhook_type":"payment","event":"payment.success"}');
    const signature = crypto.createHmac("sha256", "webhook-test-secret").update(rawBody).digest("hex");
    expect(verifyWebhookSignature(rawBody, signature)).toBe(true);
    expect(verifyWebhookSignature(Buffer.from('{"webhook_type":"payment"}'), signature)).toBe(false);
    expect(verifyWebhookSignature(rawBody, "invalid")).toBe(false);
  });

  it("accepts the documented secret-derived signature format", () => {
    const rawBody = Buffer.from('{"event":"charge.success"}');
    const signature = crypto.createHmac("sha256", "webhook-test-secret").update("webhook-test-secret").digest("hex");
    expect(verifyWebhookSignature(rawBody, signature, "secret")).toBe(true);
    expect(verifyWebhookSignature(rawBody, signature)).toBe(false);
  });

  it("accepts either valid header and rejects missing or malformed signatures", async () => {
    const rawBody = Buffer.from(JSON.stringify({ event: "charge.failed", tx_ref: "missing" }));
    const rawSignature = crypto.createHmac("sha256", "webhook-test-secret").update(rawBody).digest("hex");
    const secretSignature = crypto.createHmac("sha256", "webhook-test-secret").update("webhook-test-secret").digest("hex");

    await expect(processChapaWebhook({ rawBody, signature: rawSignature, alternateSignature: "invalid" }))
      .rejects.toMatchObject({ statusCode: 404 });
    await expect(processChapaWebhook({ rawBody, signature: "invalid", alternateSignature: secretSignature }))
      .rejects.toMatchObject({ statusCode: 404 });
    await expect(processChapaWebhook({ rawBody, signature: "invalid", alternateSignature: "" }))
      .rejects.toMatchObject({ statusCode: 401 });
    await expect(processChapaWebhook({ rawBody }))
      .rejects.toMatchObject({ statusCode: 401 });
    await expect(processChapaWebhook({ rawBody, signature: "g".repeat(64) }))
      .rejects.toMatchObject({ statusCode: 401 });
  });

  it("rejects signatures when the webhook secret is not configured", async () => {
    const script = `
      const { verifyWebhookSignature } = await import("./src/services/chapa.service.js");
      process.stdout.write(String(verifyWebhookSignature(Buffer.from("{}"), "${"a".repeat(64)}")));
    `;
    const { stdout } = await execFileAsync(process.execPath, ["--input-type=module", "-e", script], {
      cwd: process.cwd(),
      env: { ...process.env, CHAPA_WEBHOOK_SECRET: "" },
    });
    expect(stdout.trim()).toBe("false");
  });

  it("verifies with the merchant tx_ref and preserves provider HTTP failures", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ status: "failed", message: "Invalid API Key" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(verifyChapaPayment("CHPverify123")).rejects.toMatchObject({ statusCode: 502, providerStatusCode: 401, providerMessage: "Invalid API Key" });
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.chapa.co/v1/transaction/verify/CHPverify123");
    vi.unstubAllGlobals();
  });

  it("treats Chapa's documented not-paid-yet response as pending", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ status: null, message: "Payment not paid yet" }),
    }));
    await expect(verifyChapaPayment("CHPpending123")).resolves.toMatchObject({ _chapaPending: true, message: "Payment not paid yet" });
    vi.unstubAllGlobals();
  });

  it("distinguishes provider rejection, malformed responses, timeouts, and network failures", async () => {
    const request = { amount: 100, merchantReference: "CHPerror123" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ status: "failed", message: "Invalid amount" }),
    }));
    await expect(initializeChapaPayment(request)).rejects.toMatchObject({ statusCode: 502, providerStatusCode: 400, providerMessage: "Invalid amount" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => { throw new SyntaxError("invalid JSON"); },
    }));
    await expect(initializeChapaPayment(request)).rejects.toMatchObject({ statusCode: 502, providerStatusCode: 200 });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(Object.assign(new Error("aborted"), { name: "AbortError" })));
    await expect(initializeChapaPayment(request)).rejects.toMatchObject({ statusCode: 504 });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(initializeChapaPayment(request)).rejects.toMatchObject({ statusCode: 502 });
    vi.unstubAllGlobals();
  });

  it("initializes Hosted Checkout for an open Master Folio", async () => {
    const Customer = mongoose.model("Customer");
    const GroupReservation = mongoose.model("GroupReservation");
    const Folio = mongoose.model("Folio");
    const FolioItem = mongoose.model("FolioItem");
    const customer = await Customer.create({
      firstName: "Master",
      lastName: "Payer",
      email: `master-payer-${new mongoose.Types.ObjectId()}@example.invalid`,
    });
    const group = await GroupReservation.create({
      groupNumber: `GRP_CHAPA_${new mongoose.Types.ObjectId()}`,
      name: "Chapa Master Group",
      organizerCustomer: customer._id,
      createdBy: new mongoose.Types.ObjectId(),
    });
    const folio = await Folio.create({ groupReservation: group._id, customer: customer._id });
    await GroupReservation.updateOne({ _id: group._id }, { $set: { masterFolio: folio._id } });
    await FolioItem.create({
      folio: folio._id,
      type: "SERVICE",
      description: "Master checkout test charge",
      quantity: 1,
      unitPrice: 10,
      total: 10,
      sourceType: "MANUAL",
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "success", data: { checkout_url: "https://checkout.example.test/master" } }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const attempt = await initializeChapa({
      actor: {
        id: new mongoose.Types.ObjectId(),
        status: "ACTIVE",
        roleRef: { name: "BILLING", isActive: true, permissions: [{ key: "payments:create", isActive: true }] },
      },
      folioId: folio._id,
      requestedAmount: 10,
      idempotency: { scope: "chapa-master-test", keyHash: "master-key", requestHash: "master-payload" },
    });

    expect(attempt.folio.toString()).toBe(folio._id.toString());
    expect(attempt.checkoutUrl).toContain("checkout.example.test/master");
    expect(attempt.amount).toBe(10);
    vi.unstubAllGlobals();
  });

  it("records lowercase-success verification once and rejects mismatched amounts", async () => {
    const Customer = mongoose.model("Customer");
    const Folio = mongoose.model("Folio");
    const FolioItem = mongoose.model("FolioItem");
    const Payment = mongoose.model("Payment");
    const Attempt = mongoose.model("ChapaPaymentAttempt");
    const Reservation = mongoose.model("Reservation");
    const customer = await Customer.create({ firstName: "Verify", lastName: "Payer", email: `verify-${new mongoose.Types.ObjectId()}@example.invalid` });
    const reservation = await Reservation.create({ customer: customer._id, room: new mongoose.Types.ObjectId(), checkInDate: new Date("2040-01-01"), checkOutDate: new Date("2040-01-02"), numberOfGuests: 1, pricePerNight: 10, totalAmount: 10, status: "CHECKED_IN" });
    const folio = await Folio.create({ reservation: reservation._id, customer: customer._id });
    await FolioItem.create({ folio: folio._id, type: "SERVICE", description: "Verification charge", quantity: 1, unitPrice: 10, total: 10, sourceType: "MANUAL" });
    const attempt = await Attempt.create({
      folio: folio._id,
      initiatedBy: new mongoose.Types.ObjectId(),
      merchantReference: `CHPVERIFY${new mongoose.Types.ObjectId().toString().slice(-8)}`,
      chapaReference: "CHAPA-INTERNAL-1",
      amount: 10,
      amountMinor: 1000,
      currency: "ETB",
      environment: "test",
      status: "PENDING",
      idempotencyScope: "verify-test",
      idempotencyKeyHash: new mongoose.Types.ObjectId().toString(),
      idempotencyRequestHash: "verify-payload",
    });
    const verifiedResponse = {
      ok: true,
      status: 200,
      json: async () => ({ status: "success", data: { status: "success", amount: "10.00", currency: "ETB", tx_ref: attempt.merchantReference, reference: "CHAPA-INTERNAL-1", mode: "test" } }),
    };
    const mismatchResponse = {
      ok: true,
      status: 200,
      json: async () => ({ status: "success", data: { status: "success", amount: "9.00", currency: "ETB", tx_ref: attempt.merchantReference, reference: "CHAPA-INTERNAL-1", mode: "test" } }),
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(mismatchResponse).mockResolvedValue(verifiedResponse);
    vi.stubGlobal("fetch", fetchMock);
    await expect(verifyChapaAttempt(attempt.merchantReference)).rejects.toMatchObject({ statusCode: 409 });
    expect(await Payment.countDocuments({ folio: folio._id })).toBe(0);
    const result = await verifyChapaAttempt(attempt.merchantReference);
    expect(result.payment.amount).toBe(10);
    expect(await Payment.countDocuments({ folio: folio._id })).toBe(1);
    const replay = await verifyChapaAttempt(attempt.merchantReference);
    expect(replay.replay).toBe(true);
    expect(await Payment.countDocuments({ folio: folio._id })).toBe(1);
    vi.unstubAllGlobals();
  });

  it("synchronizes terminal and nonterminal verification statuses without creating payments", async () => {
    const statuses = [
      ["failed", "FAILED"],
      ["cancelled", "CANCELLED"],
      ["incomplete", "INCOMPLETE"],
      ["blocked", "BLOCKED"],
      ["auth_needed", "AUTH_NEEDED"],
      ["pending", "PENDING"],
    ];
    for (const [providerStatus, expectedStatus] of statuses) {
      const attempt = await createVerificationAttempt({ suffix: `MAP${expectedStatus}` });
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(verificationResponse(attempt, providerStatus)));
      const result = await verifyChapaAttempt(attempt.merchantReference);
      expect(result.attempt.status).toBe(expectedStatus);
      expect(result.payment).toBeNull();
      expect(await mongoose.model("Payment").countDocuments({ transactionReference: attempt.merchantReference })).toBe(0);
      vi.unstubAllGlobals();
    }
  });

  it("preserves status on provider errors and never downgrades a successful attempt", async () => {
    const attempt = await createVerificationAttempt({ suffix: "ERROR" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(Object.assign(new Error("timeout"), { name: "AbortError" })));
    await expect(verifyChapaAttempt(attempt.merchantReference)).rejects.toMatchObject({ statusCode: 504 });
    expect((await mongoose.model("ChapaPaymentAttempt").findById(attempt._id)).status).toBe("PENDING");
    vi.unstubAllGlobals();

    const successfulAttempt = await createVerificationAttempt({ suffix: "LATE", withCharge: true });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(verificationResponse(successfulAttempt, "success", "CHAPA-LATE")));
    const success = await verifyChapaAttempt(successfulAttempt.merchantReference);
    expect(success.attempt.status).toBe("SUCCESS");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(verificationResponse(successfulAttempt, "failed", "CHAPA-LATE")));
    const replay = await verifyChapaAttempt(successfulAttempt.merchantReference);
    expect(replay.replay).toBe(true);
    expect((await mongoose.model("ChapaPaymentAttempt").findById(successfulAttempt._id)).status).toBe("SUCCESS");
    vi.unstubAllGlobals();
  });

  it("allows verification after repeated pending checks without creating a duplicate payment", async () => {
    const attempt = await createVerificationAttempt({ suffix: "RETRY12", withCharge: true });
    const responses = Array.from({ length: 12 }, () => verificationResponse(attempt, "pending"));
    responses.push(verificationResponse(attempt, "success", "CHAPA-RETRY12"));
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(responses[0])
      .mockResolvedValueOnce(responses[1])
      .mockResolvedValueOnce(responses[2])
      .mockResolvedValueOnce(responses[3])
      .mockResolvedValueOnce(responses[4])
      .mockResolvedValueOnce(responses[5])
      .mockResolvedValueOnce(responses[6])
      .mockResolvedValueOnce(responses[7])
      .mockResolvedValueOnce(responses[8])
      .mockResolvedValueOnce(responses[9])
      .mockResolvedValueOnce(responses[10])
      .mockResolvedValueOnce(responses[11])
      .mockResolvedValue(responses[12]));

    for (let check = 0; check < 12; check += 1) {
      const pending = await verifyChapaAttempt(attempt.merchantReference);
      expect(pending.attempt.status).toBe("PENDING");
    }
    const success = await verifyChapaAttempt(attempt.merchantReference);
    expect(success.attempt.status).toBe("SUCCESS");
    expect(await mongoose.model("Payment").countDocuments({ transactionReference: attempt.merchantReference })).toBe(1);
    expect((await verifyChapaAttempt(attempt.merchantReference)).replay).toBe(true);
    expect(await mongoose.model("Payment").countDocuments({ transactionReference: attempt.merchantReference })).toBe(1);
    vi.unstubAllGlobals();
  });

  it("treats webhook status as untrusted and safely replays verified results", async () => {
    const attempt = await createVerificationAttempt({ suffix: "HOOK", withCharge: true });
    const payload = JSON.stringify({ event: "charge.failed", status: "failed", tx_ref: attempt.merchantReference, mode: "test" });
    const signature = crypto.createHmac("sha256", "webhook-test-secret").update(Buffer.from(payload)).digest("hex");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(verificationResponse(attempt, "success", "CHAPA-HOOK")));
    const first = await processChapaWebhook({ rawBody: Buffer.from(payload), signature });
    expect(first.attempt.status).toBe("SUCCESS");
    expect(await mongoose.model("Payment").countDocuments({ transactionReference: attempt.merchantReference })).toBe(1);
    const second = await processChapaWebhook({ rawBody: Buffer.from(payload), signature });
    expect(second.replay).toBe(true);
    expect(await mongoose.model("Payment").countDocuments({ transactionReference: attempt.merchantReference })).toBe(1);
    vi.unstubAllGlobals();
  });
});
