import Review from "../models/Review.js";
import ReviewAnalysis from "../models/ReviewAnalysis.js";
import { assertActivePermission } from "./permission.service.js";
import { analyzeSentiment } from "./sentiment.provider.js";

const allowedSentiments = new Set(["POSITIVE", "NEUTRAL", "NEGATIVE", "MIXED"]);
const cleanResult = (result) => {
  if (!result || !allowedSentiments.has(result.sentiment) || !Number.isFinite(Number(result.confidence))) throw new Error("AI provider returned an invalid analysis");
  return { sentiment: result.sentiment, confidence: Math.min(1, Math.max(0, Number(result.confidence))), positiveTopics: Array.isArray(result.positiveTopics) ? result.positiveTopics.map(String).slice(0, 10) : [], negativeTopics: Array.isArray(result.negativeTopics) ? result.negativeTopics.map(String).slice(0, 10) : [], themes: Array.isArray(result.themes) ? result.themes.map(String).slice(0, 10) : [], summary: String(result.summary || "").slice(0, 500), insight: String(result.insight || "").slice(0, 700) };
};

export const queueReviewAnalysis = (reviewId) => {
  void processReviewAnalysis(reviewId).catch(() => {});
};

export const processReviewAnalysis = async (reviewId) => {
  const review = await Review.findById(reviewId).select("_id targetType rating comment").lean();
  if (!review) throw Object.assign(new Error("Review not found"), { statusCode: 404 });
  const completed = await ReviewAnalysis.findOne({ review: review._id, status: "COMPLETED" });
  if (completed) return completed;
  const existing = await ReviewAnalysis.findOneAndUpdate({ review: review._id, status: { $in: ["PENDING", "FAILED"] } }, { $setOnInsert: { review: review._id, targetType: review.targetType, status: "PENDING" }, $inc: { attempts: 1 }, $set: { error: null } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  try {
    const provider = process.env.AI_PROVIDER === "openai" && process.env.AI_API_KEY ? "openai" : "heuristic";
    const result = cleanResult(await analyzeSentiment({ text: review.comment, rating: review.rating, targetType: review.targetType }));
    return ReviewAnalysis.findOneAndUpdate({ review: review._id }, { $set: { ...result, targetType: review.targetType, status: "COMPLETED", provider, model: provider === "openai" ? (process.env.AI_MODEL || "gpt-4o-mini") : "local-v1", analyzedAt: new Date(), error: null } }, { new: true });
  } catch (error) {
    await ReviewAnalysis.findOneAndUpdate({ review: review._id }, { $set: { status: "FAILED", error: String(error.message || "Analysis failed").slice(0, 500) } });
    throw error;
  }
};

export const retryReviewAnalysis = async ({ actor, reviewId }) => { assertActivePermission(actor, "reviews:moderate"); return processReviewAnalysis(reviewId); };
export const getReviewInsights = async ({ actor, query = {} }) => {
  assertActivePermission(actor, "reviews:moderate");
  const filter = { status: "COMPLETED" };
  if (["HOTEL", "RESTAURANT"].includes(String(query.kind).toUpperCase())) filter.targetType = String(query.kind).toUpperCase();
  if (["POSITIVE", "NEUTRAL", "NEGATIVE", "MIXED"].includes(String(query.sentiment).toUpperCase())) filter.sentiment = String(query.sentiment).toUpperCase();
  const analyses = await ReviewAnalysis.find(filter).sort({ createdAt: -1 }).limit(200).populate({ path: "review", select: "comment rating targetType status createdAt", populate: [{ path: "customer", select: "firstName lastName" }, { path: "reservation", select: "reservationNumber" }, { path: "restaurantOrder", select: "orderNumber" }] }).lean();
  const counts = Object.fromEntries(["POSITIVE", "NEUTRAL", "NEGATIVE", "MIXED"].map((sentiment) => [sentiment, analyses.filter((item) => item.sentiment === sentiment).length]));
  const topics = (key) => Object.entries(analyses.flatMap((item) => item[key] || []).reduce((acc, topic) => ({ ...acc, [topic]: (acc[topic] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([topic, count]) => ({ topic, count }));
  return { totalAnalyzed: analyses.length, sentimentDistribution: counts, hotel: analyses.filter((item) => item.targetType === "HOTEL").length, restaurant: analyses.filter((item) => item.targetType === "RESTAURANT").length, positiveTopics: topics("positiveTopics"), negativeTopics: topics("negativeTopics"), recentNegative: analyses.filter((item) => item.sentiment === "NEGATIVE" || item.sentiment === "MIXED").slice(0, 10), providerConfigured: process.env.AI_PROVIDER === "openai" && Boolean(process.env.AI_API_KEY) };
};
