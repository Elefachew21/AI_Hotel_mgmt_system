const DEFAULT_TIMEOUT_MS = 10_000;
const PROBABILITY_TOLERANCE = 0.001;

export class ReviewSentimentClientError extends Error {
  constructor(message, code, { statusCode = null, cause = null } = {}) {
    super(message, { cause });
    this.name = "ReviewSentimentClientError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

const config = () => {
  const baseUrl = String(process.env.SENTIMENT_SERVICE_URL || "").trim().replace(/\/+$/, "");
  const token = String(process.env.SENTIMENT_SERVICE_TOKEN || "").trim();
  const configuredTimeout = Number(process.env.SENTIMENT_REQUEST_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  if (!baseUrl || !token || !Number.isInteger(configuredTimeout) || configuredTimeout <= 0) {
    throw new ReviewSentimentClientError(
      "Sentiment service configuration is incomplete.",
      "SENTIMENT_CONFIGURATION_INVALID",
    );
  }
  return { baseUrl, token, timeoutMs: configuredTimeout };
};

const invalidResponse = (message) => new ReviewSentimentClientError(
  message,
  "SENTIMENT_RESPONSE_INVALID",
);

const validateResult = (body) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalidResponse("Sentiment response is invalid.");
  if (body.sentiment !== "Positive" && body.sentiment !== "Negative") throw invalidResponse("Sentiment response category is invalid.");

  const probabilities = [body.positive_probability, body.negative_probability, body.confidence];
  if (probabilities.some((value) => typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1)) {
    throw invalidResponse("Sentiment response probabilities are invalid.");
  }
  if (Math.abs((body.positive_probability + body.negative_probability) - 1) > PROBABILITY_TOLERANCE) {
    throw invalidResponse("Sentiment response probabilities do not form a valid distribution.");
  }

  const selectedProbability = body.sentiment === "Positive" ? body.positive_probability : body.negative_probability;
  if (Math.abs(body.confidence - selectedProbability) > PROBABILITY_TOLERANCE) {
    throw invalidResponse("Sentiment response confidence is invalid.");
  }
  if (typeof body.model_version !== "string" || !body.model_version.trim()) {
    throw invalidResponse("Sentiment response model version is invalid.");
  }

  return {
    sentiment: body.sentiment,
    positiveProbability: body.positive_probability,
    negativeProbability: body.negative_probability,
    confidence: body.confidence,
    modelVersion: body.model_version.trim(),
  };
};

export const analyzeReviewSentiment = async (review) => {
  if (typeof review !== "string" || !review.trim()) {
    throw new ReviewSentimentClientError("Review text must be a non-empty string.", "SENTIMENT_INPUT_INVALID");
  }

  const { baseUrl, token, timeoutMs } = config();
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let response;
  try {
    response = await fetch(`${baseUrl}/predict`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ review }),
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut || error?.name === "AbortError") {
      throw new ReviewSentimentClientError("Sentiment service request timed out.", "SENTIMENT_TIMEOUT", { cause: error });
    }
    throw new ReviewSentimentClientError("Sentiment service could not be reached.", "SENTIMENT_CONNECTION_FAILED", { cause: error });
  } finally {
    clearTimeout(timeout);
  }

  if (!response?.ok) {
    if (response?.status === 401 || response?.status === 403) {
      throw new ReviewSentimentClientError("Sentiment service authentication failed.", "SENTIMENT_AUTHENTICATION_FAILED", { statusCode: response.status });
    }
    throw new ReviewSentimentClientError("Sentiment service returned an HTTP error.", "SENTIMENT_HTTP_ERROR", { statusCode: response?.status || null });
  }

  let body;
  try {
    body = await response.json();
  } catch (error) {
    throw new ReviewSentimentClientError("Sentiment service returned malformed JSON.", "SENTIMENT_RESPONSE_MALFORMED", { cause: error });
  }

  return validateResult(body);
};
