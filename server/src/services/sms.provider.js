const DEFAULT_BASE_URL = "https://api.smshub.et";

const providerError = (message, { code = "SMS_PROVIDER_ERROR", retryable = false, statusCode = null } = {}) => {
  const error = new Error(message);
  error.code = code;
  error.retryable = retryable;
  error.statusCode = statusCode;
  return error;
};

const config = () => ({
  enabled: String(process.env.SMS_ENABLED || "false").toLowerCase() === "true",
  provider: String(process.env.SMS_PROVIDER || "smshub").toLowerCase(),
  apiKey: process.env.SMSHUB_API_KEY,
  baseUrl: (process.env.SMSHUB_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, ""),
  testMode: String(process.env.SMSHUB_TEST_MODE || "false").toLowerCase() === "true",
});

export const sendSms = async ({ phone, message }) => {
  const settings = config();
  if (!settings.enabled) throw providerError("SMS delivery is disabled", { code: "SMS_DISABLED" });
  if (settings.provider !== "smshub") throw providerError("Unsupported SMS provider", { code: "SMS_PROVIDER_UNSUPPORTED" });
  if (!settings.apiKey) throw providerError("SMSHub API key is not configured", { code: "SMS_PROVIDER_NOT_CONFIGURED" });

  const response = await fetch(`${settings.baseUrl}${settings.testMode ? "/api/test" : "/api/sms"}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${settings.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ msisdn: phone, text: message }),
    signal: AbortSignal.timeout(30000),
  });

  let body = null;
  try { body = await response.json(); } catch { body = {}; }
  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw providerError(body.message || `SMS provider request failed (${response.status})`, {
      code: body.error_type || "SMS_PROVIDER_REQUEST_FAILED",
      retryable,
      statusCode: response.status,
    });
  }

  const data = body.data || {};
  return {
    provider: "SMSHUB",
    messageId: data.message_id || null,
    requestId: body.request_id || null,
    providerStatus: data.message_status || (settings.testMode ? "test_passed" : null),
  };
};

export const getSmsConfig = () => {
  const settings = config();
  return { enabled: settings.enabled, provider: settings.provider, configured: Boolean(settings.apiKey) };
};
