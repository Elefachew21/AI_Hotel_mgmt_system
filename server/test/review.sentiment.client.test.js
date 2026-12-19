import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeReviewSentiment } from "../src/services/reviewSentimentClient.service.js";

const originalEnvironment = {
  url: process.env.SENTIMENT_SERVICE_URL,
  token: process.env.SENTIMENT_SERVICE_TOKEN,
  timeout: process.env.SENTIMENT_REQUEST_TIMEOUT_MS,
};

const configure = () => {
  process.env.SENTIMENT_SERVICE_URL = "http://127.0.0.1:5050/";
  process.env.SENTIMENT_SERVICE_TOKEN = "test-service-token";
  process.env.SENTIMENT_REQUEST_TIMEOUT_MS = "1000";
};

const response = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: vi.fn().mockResolvedValue(body),
});

const positive = () => ({ sentiment: "Positive", positive_probability: 0.9, negative_probability: 0.1, confidence: 0.9, model_version: "friend-bilstm-v1" });
const negative = () => ({ sentiment: "Negative", positive_probability: 0.1, negative_probability: 0.9, confidence: 0.9, model_version: "friend-bilstm-v1" });

afterEach(() => {
  vi.unstubAllGlobals();
  for (const [key, value] of Object.entries({ SENTIMENT_SERVICE_URL: originalEnvironment.url, SENTIMENT_SERVICE_TOKEN: originalEnvironment.token, SENTIMENT_REQUEST_TIMEOUT_MS: originalEnvironment.timeout })) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

describe("review sentiment client", () => {
  it("normalizes a successful Positive response", async () => {
    configure();
    const fetchMock = vi.fn().mockResolvedValue(response(positive()));
    vi.stubGlobal("fetch", fetchMock);
    await expect(analyzeReviewSentiment("The room was excellent.")).resolves.toEqual({ sentiment: "Positive", positiveProbability: 0.9, negativeProbability: 0.1, confidence: 0.9, modelVersion: "friend-bilstm-v1" });
    expect(fetchMock).toHaveBeenCalledWith("http://127.0.0.1:5050/predict", expect.objectContaining({ method: "POST", headers: { Authorization: "Bearer test-service-token", "Content-Type": "application/json" }, body: JSON.stringify({ review: "The room was excellent." }), signal: expect.any(AbortSignal) }));
  });

  it("normalizes a successful Negative response", async () => {
    configure(); vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(negative())));
    await expect(analyzeReviewSentiment("The room was dirty.")).resolves.toMatchObject({ sentiment: "Negative", negativeProbability: 0.9, confidence: 0.9 });
  });

  it("rejects missing configuration", async () => {
    delete process.env.SENTIMENT_SERVICE_URL; delete process.env.SENTIMENT_SERVICE_TOKEN;
    await expect(analyzeReviewSentiment("Review")).rejects.toMatchObject({ code: "SENTIMENT_CONFIGURATION_INVALID" });
  });

  it("maps timeout and connection failures safely", async () => {
    configure();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(Object.assign(new Error("aborted"), { name: "AbortError" })));
    await expect(analyzeReviewSentiment("Review")).rejects.toMatchObject({ code: "SENTIMENT_TIMEOUT" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(analyzeReviewSentiment("Review")).rejects.toMatchObject({ code: "SENTIMENT_CONNECTION_FAILED" });
  });

  it("maps authentication and other HTTP errors without reading provider content", async () => {
    configure();
    const auth = response({ secret: "must not be exposed" }, 401); vi.stubGlobal("fetch", vi.fn().mockResolvedValue(auth));
    await expect(analyzeReviewSentiment("Review")).rejects.toMatchObject({ code: "SENTIMENT_AUTHENTICATION_FAILED", statusCode: 401 });
    const server = response({ secret: "must not be exposed" }, 500); vi.stubGlobal("fetch", vi.fn().mockResolvedValue(server));
    await expect(analyzeReviewSentiment("Review")).rejects.toMatchObject({ code: "SENTIMENT_HTTP_ERROR", statusCode: 500 });
    expect(server.json).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON and invalid sentiment data", async () => {
    configure();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: vi.fn().mockRejectedValue(new Error("bad json")) }));
    await expect(analyzeReviewSentiment("Review")).rejects.toMatchObject({ code: "SENTIMENT_RESPONSE_MALFORMED" });
    for (const body of [
      { ...positive(), sentiment: "Mixed" },
      { ...positive(), positive_probability: 1.2 },
      { ...positive(), negative_probability: 0.2 },
      { ...positive(), confidence: 0.1 },
      { ...positive(), model_version: "" },
    ]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(body)));
      await expect(analyzeReviewSentiment("Review")).rejects.toMatchObject({ code: "SENTIMENT_RESPONSE_INVALID" });
    }
  });

  it("does not retry requests inside the client", async () => {
    configure();
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline")); vi.stubGlobal("fetch", fetchMock);
    await expect(analyzeReviewSentiment("Review")).rejects.toMatchObject({ code: "SENTIMENT_CONNECTION_FAILED" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
