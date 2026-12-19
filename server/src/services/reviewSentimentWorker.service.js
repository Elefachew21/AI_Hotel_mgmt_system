import Review from "../models/Review.js";
import ReviewAnalysis from "../models/ReviewAnalysis.js";
import logger from "../config/logger.js";
import { analyzeReviewSentiment } from "./reviewSentimentClient.service.js";

const positiveInteger = (value, fallback) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const settings = () => ({
  enabled: String(process.env.SENTIMENT_ANALYSIS_ENABLED || "false").toLowerCase() === "true"
    && Boolean(process.env.SENTIMENT_SERVICE_URL)
    && Boolean(process.env.SENTIMENT_SERVICE_TOKEN),
  maxAttempts: positiveInteger(process.env.SENTIMENT_WORKER_MAX_ATTEMPTS, 3),
  retryDelayMs: positiveInteger(process.env.SENTIMENT_WORKER_RETRY_DELAY_MS, 60_000),
  leaseMs: positiveInteger(process.env.SENTIMENT_WORKER_LEASE_MS, 120_000),
  batchSize: positiveInteger(process.env.SENTIMENT_WORKER_BATCH_SIZE, 10),
});

export const isReviewSentimentWorkerEnabled = () => settings().enabled;

const safeError = (error) => String(error?.code || error?.message || "SENTIMENT_WORKER_FAILED").slice(0, 120);
const isRetryable = (error) => error?.code === "SENTIMENT_TIMEOUT"
  || error?.code === "SENTIMENT_CONNECTION_FAILED"
  || (error?.code === "SENTIMENT_HTTP_ERROR" && (error.statusCode === 429 || error.statusCode >= 500));

let workerCycleRunning = false;

const recoverAbandonedJobs = async ({ now, leaseMs, maxAttempts }) => {
  const cutoff = new Date(now.getTime() - leaseMs);
  await ReviewAnalysis.updateMany(
    { status: "PROCESSING", lockedAt: { $lte: cutoff }, attempts: { $gte: maxAttempts } },
    { $set: { status: "FAILED", failedAt: now, lockedAt: null, nextAttemptAt: null, lastError: "SENTIMENT_WORKER_LEASE_EXPIRED" } },
    { runValidators: true },
  );
};

const claimNextJob = async ({ now, leaseMs, maxAttempts }) => {
  const cutoff = new Date(now.getTime() - leaseMs);
  return ReviewAnalysis.findOneAndUpdate(
    {
      attempts: { $lt: maxAttempts },
      $or: [
        { status: "QUEUED", $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] },
        { status: "PROCESSING", lockedAt: { $lte: cutoff } },
      ],
    },
    { $set: { status: "PROCESSING", lockedAt: now, startedAt: now }, $inc: { attempts: 1 } },
    { sort: { createdAt: 1, _id: 1 }, new: true, runValidators: true },
  );
};

const ownsJob = (job) => ({ _id: job._id, status: "PROCESSING", lockedAt: job.lockedAt, attempts: job.attempts });

const markFailed = async (job, now, errorCode) => {
  await ReviewAnalysis.updateOne(
    ownsJob(job),
    { $set: { status: "FAILED", failedAt: now, lockedAt: null, nextAttemptAt: null, lastError: errorCode } },
    { runValidators: true },
  );
};

const processJob = async (job, { now, maxAttempts, retryDelayMs }) => {
  const review = await Review.findById(job.review).select("comment").lean();
  if (!review) {
    await markFailed(job, now, "REVIEW_NOT_FOUND");
    return;
  }

  try {
    const result = await analyzeReviewSentiment(review.comment);
    await ReviewAnalysis.updateOne(
      ownsJob(job),
      {
        $set: {
          status: "COMPLETED",
          sentiment: result.sentiment.toUpperCase(),
          positiveProbability: result.positiveProbability,
          negativeProbability: result.negativeProbability,
          confidence: result.confidence,
          modelVersion: result.modelVersion,
          completedAt: new Date(),
          lockedAt: null,
          nextAttemptAt: null,
          lastError: null,
        },
      },
      { runValidators: true },
    );
  } catch (error) {
    const errorCode = safeError(error);
    const retry = isRetryable(error) && job.attempts < maxAttempts;
    if (!retry) {
      await markFailed(job, new Date(), errorCode);
      return;
    }
    await ReviewAnalysis.updateOne(
      ownsJob(job),
      { $set: { status: "QUEUED", lockedAt: null, nextAttemptAt: new Date(Date.now() + retryDelayMs), lastError: errorCode } },
      { runValidators: true },
    );
  }
};

export const processReviewSentimentJobs = async ({ limit } = {}) => {
  const config = settings();
  if (!config.enabled) return 0;

  const batchSize = Math.min(positiveInteger(limit, config.batchSize), config.batchSize);
  const now = new Date();
  await recoverAbandonedJobs({ now, leaseMs: config.leaseMs, maxAttempts: config.maxAttempts });

  let processed = 0;
  while (processed < batchSize) {
    const job = await claimNextJob({ now: new Date(), leaseMs: config.leaseMs, maxAttempts: config.maxAttempts });
    if (!job) break;
    processed += 1;
    try {
      await processJob(job, config);
    } catch (error) {
      logger.error({ reviewAnalysisId: job._id, error: safeError(error) }, "Review sentiment job failed unexpectedly");
    }
  }
  return processed;
};

export const runReviewSentimentWorker = async (options = {}) => {
  if (workerCycleRunning) return 0;
  workerCycleRunning = true;
  try {
    return await processReviewSentimentJobs(options);
  } catch (error) {
    logger.error({ error: safeError(error) }, "Review sentiment worker cycle failed");
    return 0;
  } finally {
    workerCycleRunning = false;
  }
};
