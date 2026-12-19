import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/services/reviewSentimentClient.service.js", () => ({
  analyzeReviewSentiment: vi.fn(),
}));

import Review from "../src/models/Review.js";
import ReviewAnalysis from "../src/models/ReviewAnalysis.js";
import { analyzeReviewSentiment } from "../src/services/reviewSentimentClient.service.js";
import { processReviewSentimentJobs, runReviewSentimentWorker } from "../src/services/reviewSentimentWorker.service.js";

const result = (sentiment) => ({
  sentiment,
  positiveProbability: sentiment === "Positive" ? 0.9 : 0.1,
  negativeProbability: sentiment === "Positive" ? 0.1 : 0.9,
  confidence: 0.9,
  modelVersion: "friend-bilstm-v1",
});

const review = () => Review.create({ rating: 4, comment: "A useful review with enough detail." });

beforeEach(async () => {
  process.env.SENTIMENT_ANALYSIS_ENABLED = "true";
  process.env.SENTIMENT_SERVICE_URL = "http://127.0.0.1:5050";
  process.env.SENTIMENT_SERVICE_TOKEN = "test-token";
  process.env.SENTIMENT_WORKER_MAX_ATTEMPTS = "3";
  process.env.SENTIMENT_WORKER_RETRY_DELAY_MS = "60000";
  process.env.SENTIMENT_WORKER_LEASE_MS = "120000";
  process.env.SENTIMENT_WORKER_BATCH_SIZE = "10";
  vi.clearAllMocks();
  await Promise.all([ReviewAnalysis.deleteMany({}), Review.deleteMany({})]);
});

describe("review sentiment worker", () => {
  it("processes and persists Positive and Negative results", async () => {
    const positiveReview = await review();
    const negativeReview = await review();
    await ReviewAnalysis.create([{ review: positiveReview._id }, { review: negativeReview._id }]);
    analyzeReviewSentiment.mockResolvedValueOnce(result("Positive")).mockResolvedValueOnce(result("Negative"));

    expect(await processReviewSentimentJobs()).toBe(2);
    await expect(ReviewAnalysis.findOne({ review: positiveReview._id }).lean()).resolves.toMatchObject({ status: "COMPLETED", sentiment: "POSITIVE", positiveProbability: 0.9 });
    await expect(ReviewAnalysis.findOne({ review: negativeReview._id }).lean()).resolves.toMatchObject({ status: "COMPLETED", sentiment: "NEGATIVE", negativeProbability: 0.9 });
  });

  it("does not modify the original review while processing sentiment", async () => {
    const savedReview = await Review.create({
      rating: 5,
      comment: "The room was clean and the staff were friendly.",
      status: "APPROVED",
      moderationReason: "Reviewed by manager",
    });
    const before = await Review.findById(savedReview._id).lean();
    await ReviewAnalysis.create({ review: savedReview._id });
    analyzeReviewSentiment.mockResolvedValue(result("Positive"));

    await processReviewSentimentJobs({ limit: 1 });

    const after = await Review.findById(savedReview._id).lean();
    expect(after).toEqual(before);
  });

  it("does not overwrite existing prediction data when the client response is invalid", async () => {
    const savedReview = await review();
    const existing = await ReviewAnalysis.create({
      review: savedReview._id,
      positiveProbability: 0.8,
      negativeProbability: 0.2,
      confidence: 0.8,
      sentiment: "POSITIVE",
      modelVersion: "verified-model-v1",
    });
    analyzeReviewSentiment.mockRejectedValue(Object.assign(new Error("invalid response"), { code: "SENTIMENT_RESPONSE_INVALID" }));

    await processReviewSentimentJobs({ limit: 1 });

    await expect(ReviewAnalysis.findById(existing._id).lean()).resolves.toMatchObject({
      status: "FAILED",
      sentiment: "POSITIVE",
      positiveProbability: 0.8,
      negativeProbability: 0.2,
      confidence: 0.8,
      modelVersion: "verified-model-v1",
    });
  });

  it("does not claim jobs when sentiment analysis is not explicitly configured", async () => {
    delete process.env.SENTIMENT_ANALYSIS_ENABLED;
    const claimSpy = vi.spyOn(ReviewAnalysis, "findOneAndUpdate");
    const savedReview = await review();
    await ReviewAnalysis.create({ review: savedReview._id });

    await expect(processReviewSentimentJobs({ limit: 1 })).resolves.toBe(0);

    expect(claimSpy).not.toHaveBeenCalled();
    expect(await ReviewAnalysis.findOne({ review: savedReview._id }).lean()).toMatchObject({ status: "QUEUED", attempts: 0 });
    claimSpy.mockRestore();
  });

  it.each([
    ["SENTIMENT_SERVICE_URL", "SENTIMENT_SERVICE_TOKEN"],
    ["SENTIMENT_SERVICE_TOKEN", "SENTIMENT_SERVICE_URL"],
  ])("remains disabled when %s is missing", async (missingKey, presentKey) => {
    delete process.env[missingKey];
    process.env[presentKey] = "configured";
    const claimSpy = vi.spyOn(ReviewAnalysis, "findOneAndUpdate");
    const savedReview = await review();
    await ReviewAnalysis.create({ review: savedReview._id });

    await expect(processReviewSentimentJobs({ limit: 1 })).resolves.toBe(0);

    expect(claimSpy).not.toHaveBeenCalled();
    expect(await ReviewAnalysis.findOne({ review: savedReview._id }).lean()).toMatchObject({ status: "QUEUED", attempts: 0 });
    claimSpy.mockRestore();
  });

  it("uses Mongoose update validators when persisting worker state", async () => {
    const savedReview = await review();
    await ReviewAnalysis.create({ review: savedReview._id });
    analyzeReviewSentiment.mockResolvedValue(result("Positive"));
    const updateSpy = vi.spyOn(ReviewAnalysis, "updateOne");

    await processReviewSentimentJobs();

    expect(updateSpy.mock.calls.length).toBeGreaterThan(0);
    expect(updateSpy.mock.calls.every((call) => call[2]?.runValidators === true)).toBe(true);
    updateSpy.mockRestore();
  });

  it("prevents concurrent workers from claiming the same active job", async () => {
    const savedReview = await review();
    await ReviewAnalysis.create({ review: savedReview._id });
    let release;
    analyzeReviewSentiment.mockImplementation(() => new Promise((resolve) => { release = () => resolve(result("Positive")); }));

    const first = processReviewSentimentJobs({ limit: 1 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = processReviewSentimentJobs({ limit: 1 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(analyzeReviewSentiment).toHaveBeenCalledTimes(1);
    release();
    await Promise.all([first, second]);
    expect(await ReviewAnalysis.countDocuments({ status: "COMPLETED" })).toBe(1);
  });

  it("requeues temporary failures with a bounded retry delay", async () => {
    const savedReview = await review();
    await ReviewAnalysis.create({ review: savedReview._id });
    analyzeReviewSentiment.mockRejectedValue(Object.assign(new Error("offline"), { code: "SENTIMENT_CONNECTION_FAILED" }));

    await processReviewSentimentJobs();
    await expect(ReviewAnalysis.findOne({ review: savedReview._id }).lean()).resolves.toMatchObject({ status: "QUEUED", attempts: 1, lastError: "SENTIMENT_CONNECTION_FAILED" });
  });

  it("marks exhausted attempts as FAILED", async () => {
    const savedReview = await review();
    await ReviewAnalysis.create({ review: savedReview._id, attempts: 2 });
    analyzeReviewSentiment.mockRejectedValue(Object.assign(new Error("offline"), { code: "SENTIMENT_CONNECTION_FAILED" }));

    await processReviewSentimentJobs();
    await expect(ReviewAnalysis.findOne({ review: savedReview._id }).lean()).resolves.toMatchObject({ status: "FAILED", attempts: 3, lastError: "SENTIMENT_CONNECTION_FAILED" });
  });

  it("recovers an expired PROCESSING job", async () => {
    const savedReview = await review();
    await ReviewAnalysis.create({ review: savedReview._id, status: "PROCESSING", attempts: 1, lockedAt: new Date(Date.now() - 300000) });
    analyzeReviewSentiment.mockResolvedValue(result("Positive"));

    await processReviewSentimentJobs();
    await expect(ReviewAnalysis.findOne({ review: savedReview._id }).lean()).resolves.toMatchObject({ status: "COMPLETED", sentiment: "POSITIVE", attempts: 2 });
  });

  it("safely fails jobs with missing reviews and invalid client responses", async () => {
    const missingReviewId = new mongoose.Types.ObjectId();
    const missing = await ReviewAnalysis.create({ review: missingReviewId });
    const savedReview = await review();
    const invalid = await ReviewAnalysis.create({ review: savedReview._id });
    analyzeReviewSentiment.mockRejectedValueOnce(Object.assign(new Error("invalid"), { code: "SENTIMENT_RESPONSE_INVALID" }));

    await processReviewSentimentJobs();
    await expect(ReviewAnalysis.findById(missing._id).lean()).resolves.toMatchObject({ status: "FAILED", lastError: "REVIEW_NOT_FOUND" });
    await expect(ReviewAnalysis.findById(invalid._id).lean()).resolves.toMatchObject({ status: "FAILED", lastError: "SENTIMENT_RESPONSE_INVALID" });
  });

  it("contains worker-level database failures", async () => {
    const updateSpy = vi.spyOn(ReviewAnalysis, "updateMany").mockRejectedValueOnce(new Error("database unavailable"));
    await expect(runReviewSentimentWorker()).resolves.toBe(0);
    updateSpy.mockRestore();
  });

  it("does not overlap a slow worker cycle", async () => {
    const savedReview = await review();
    await ReviewAnalysis.create({ review: savedReview._id });
    let release;
    analyzeReviewSentiment.mockImplementation(() => new Promise((resolve) => { release = () => resolve(result("Positive")); }));

    const first = runReviewSentimentWorker({ limit: 1 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await expect(runReviewSentimentWorker({ limit: 1 })).resolves.toBe(0);
    expect(analyzeReviewSentiment).toHaveBeenCalledTimes(1);
    release();
    await first;
  });
});
