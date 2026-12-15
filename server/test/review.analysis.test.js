import { describe, expect, it } from "vitest";
import { heuristicAnalyze } from "../src/services/sentiment.provider.js";

describe("review sentiment analysis fallback", () => {
  it("detects positive English hospitality feedback", () => {
    const result = heuristicAnalyze({ text: "The room was clean and comfortable, and the staff were friendly.", rating: 5, targetType: "HOTEL" });
    expect(result.sentiment).toBe("POSITIVE");
    expect(result.positiveTopics.length).toBeGreaterThan(0);
  });
  it("detects negative English feedback", () => {
    expect(heuristicAnalyze({ text: "The room was dirty and the service was slow.", rating: 1, targetType: "HOTEL" }).sentiment).toBe("NEGATIVE");
  });
  it("detects mixed feedback", () => {
    expect(heuristicAnalyze({ text: "The food was delicious but the waiting time was slow.", rating: 3, targetType: "RESTAURANT" }).sentiment).toBe("MIXED");
  });
  it("handles Amharic text without throwing", () => {
    const result = heuristicAnalyze({ text: "ምግቡ ጥሩ ነው ነገር ግን አገልግሎቱ ዘገየ።", rating: 3, targetType: "RESTAURANT" });
    expect(["POSITIVE", "NEGATIVE", "MIXED", "NEUTRAL"]).toContain(result.sentiment);
  });
});
