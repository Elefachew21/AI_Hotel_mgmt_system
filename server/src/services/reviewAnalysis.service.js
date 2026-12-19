import ReviewAnalysis from "../models/ReviewAnalysis.js";

export const enqueueReviewAnalysis = async (reviewId) => {
  const now = new Date();

  try {
    return await ReviewAnalysis.findOneAndUpdate(
      { review: reviewId },
      {
        $setOnInsert: {
          review: reviewId,
          status: "QUEUED",
          attempts: 0,
          nextAttemptAt: now,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (error?.code === 11000) {
      const existing = await ReviewAnalysis.findOne({ review: reviewId });
      if (existing) return existing;
    }
    throw error;
  }
};
