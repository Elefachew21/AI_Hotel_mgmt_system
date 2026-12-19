import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import Review from "../src/models/Review.js";
import ReviewAnalysis from "../src/models/ReviewAnalysis.js";
import { getSentimentReport } from "../src/services/reports.service.js";

const actor = (permission = "reports:sentiment:read") => ({
  id: new mongoose.Types.ObjectId(),
  status: "ACTIVE",
  roleRef: { name: "MANAGER", isActive: true, permissions: [{ key: permission, isActive: true }] },
});

const review = (targetType, createdAt) => Review.create({ targetType, rating: 4, comment: "A sufficiently detailed review comment.", createdAt, updatedAt: createdAt });
const analysis = (savedReview, status, sentiment = null) => ReviewAnalysis.create({ review: savedReview._id, status, sentiment, confidence: sentiment ? 0.9 : null, positiveProbability: sentiment === "POSITIVE" ? 0.9 : sentiment ? 0.1 : null, negativeProbability: sentiment === "NEGATIVE" ? 0.9 : sentiment ? 0.1 : null, modelVersion: sentiment ? "test-model" : null });

beforeEach(async () => {
  await Promise.all([Review.deleteMany({}), ReviewAnalysis.deleteMany({})]);
});

describe("sentiment reporting", () => {
  it("rejects staff without the dedicated permission", async () => {
    await expect(getSentimentReport(actor("reviews:moderate"), {})).rejects.toMatchObject({ statusCode: 403 });
  });

  it("allows SUPER_ADMIN through the existing bypass", async () => {
    const saved = await review("HOTEL", new Date("2025-01-02T12:00:00Z"));
    await analysis(saved, "COMPLETED", "POSITIVE");
    await expect(getSentimentReport({ id: new mongoose.Types.ObjectId(), roleRef: { name: "SUPER_ADMIN", isActive: true } }, { startDate: "2025-01-01", endDate: "2025-01-03" })).resolves.toMatchObject({ overview: { total: 1, positive: 1, positivePercentage: 100 } });
  });

  it("aggregates statuses, polarity, percentages, sources, and observed trend buckets", async () => {
    const hotel = await review("HOTEL", new Date("2025-01-02T12:00:00Z"));
    const restaurant = await review("RESTAURANT", new Date("2025-01-03T12:00:00Z"));
    const queued = await review("HOTEL", new Date("2025-01-04T12:00:00Z"));
    const processing = await review("HOTEL", new Date("2025-01-04T13:00:00Z"));
    const failed = await review("RESTAURANT", new Date("2025-01-04T14:00:00Z"));
    await Promise.all([analysis(hotel, "COMPLETED", "POSITIVE"), analysis(restaurant, "COMPLETED", "NEGATIVE"), analysis(queued, "QUEUED"), analysis(processing, "PROCESSING"), analysis(failed, "FAILED")]);

    const result = await getSentimentReport(actor(), { startDate: "2025-01-01", endDate: "2025-01-05", limit: 50 });
    expect(result.overview).toMatchObject({ total: 5, completed: 2, positive: 1, negative: 1, queued: 1, processing: 1, failed: 1, positivePercentage: 50, negativePercentage: 50 });
    expect(result.sourceBreakdown).toEqual([{ sourceType: "HOTEL", total: 3, completed: 1, positive: 1, negative: 0 }, { sourceType: "RESTAURANT", total: 2, completed: 1, positive: 0, negative: 1 }]);
    expect(result.trend).toEqual([{ date: "2025-01-02", positive: 1, negative: 0 }, { date: "2025-01-03", positive: 0, negative: 1 }]);
  });

  it("filters by source, status, and explicit dates over period defaults", async () => {
    const old = await review("HOTEL", new Date("2024-01-01T12:00:00Z"));
    const current = await review("RESTAURANT", new Date("2025-02-02T12:00:00Z"));
    await Promise.all([analysis(old, "COMPLETED", "POSITIVE"), analysis(current, "FAILED")]);
    const result = await getSentimentReport(actor(), { period: "YEARLY", startDate: "2025-02-01", endDate: "2025-02-03", sourceType: "RESTAURANT", status: "FAILED" });
    expect(result.overview).toMatchObject({ total: 1, completed: 0, failed: 1 });
    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({ sourceType: "RESTAURANT", status: "FAILED" });
  });

  it("returns zero percentages and safe empty pagination", async () => {
    const result = await getSentimentReport(actor(), { startDate: "2025-01-01", endDate: "2025-01-02" });
    expect(result.overview).toMatchObject({ total: 0, completed: 0, positivePercentage: 0, negativePercentage: 0 });
    expect(result.records).toEqual([]);
    expect(result.pagination).toEqual({ page: 1, limit: 10, total: 0, totalPages: 0 });
  });

  it("paginates newest records first and excludes personal or comment fields", async () => {
    for (const day of ["2025-01-01", "2025-01-02", "2025-01-03"]) {
      const saved = await review("HOTEL", new Date(`${day}T12:00:00Z`));
      await analysis(saved, "COMPLETED", "POSITIVE");
    }
    const result = await getSentimentReport(actor(), { startDate: "2025-01-01", endDate: "2025-01-04", page: 2, limit: 2 });
    expect(result.pagination).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
    expect(result.records).toHaveLength(1);
    expect(Object.keys(result.records[0]).sort()).toEqual(["confidence", "negativeProbability", "positiveProbability", "reviewDate", "sentiment", "sourceType", "status"].sort());
    expect(JSON.stringify(result)).not.toContain("review comment");
  });

  it("ignores analyses whose Review is missing and rejects invalid queries", async () => {
    await ReviewAnalysis.create({ review: new mongoose.Types.ObjectId(), status: "COMPLETED", sentiment: "POSITIVE" });
    await expect(getSentimentReport(actor(), { sourceType: "INVALID" })).rejects.toMatchObject({ statusCode: 400 });
    await expect(getSentimentReport(actor(), { startDate: "2025-02-02", endDate: "2025-02-01" })).rejects.toMatchObject({ statusCode: 400 });
    await expect(getSentimentReport(actor(), { limit: 51 })).rejects.toMatchObject({ statusCode: 400 });
    await expect(getSentimentReport(actor(), { startDate: "not-a-date" })).rejects.toMatchObject({ statusCode: 400 });
    await expect(getSentimentReport(actor(), {})).resolves.toMatchObject({ overview: { total: 0 } });
  });
});
