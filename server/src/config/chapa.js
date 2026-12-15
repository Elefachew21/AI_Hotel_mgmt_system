const environment = (process.env.CHAPA_ENV || "test").toLowerCase();

if (!["test", "live"].includes(environment)) {
  throw new Error("CHAPA_ENV must be either test or live");
}

export const chapaConfig = Object.freeze({
  baseUrl: "https://api.chapa.co",
  environment,
  secretKey: process.env.CHAPA_SECRET_KEY || "",
  webhookSecret: process.env.CHAPA_WEBHOOK_SECRET || "",
  callbackUrl: process.env.CHAPA_CALLBACK_URL || "",
  // This is the browser destination only. It must never be the server
  // callback URL and must be supplied explicitly per environment.
  frontendReturnUrl:
    process.env.CHAPA_FRONTEND_RETURN_URL ||
    (process.env.FRONTEND_URL && `${process.env.FRONTEND_URL.replace(/\/$/, "")}/payment/chapa/return`) ||
    "",
  timeoutMs: Number(process.env.CHAPA_TIMEOUT_MS || 10000),
});

export const buildChapaFrontendReturnUrl = (merchantReference, returnPath = null) => {
  if (!chapaConfig.frontendReturnUrl)
    throw Object.assign(new Error("Chapa frontend return URL is not configured"), { statusCode: 503, code: "CHAPA_RETURN_URL_NOT_CONFIGURED" });
  if (!chapaConfig.callbackUrl)
    throw Object.assign(new Error("Chapa server callback URL is not configured"), { statusCode: 503, code: "CHAPA_CALLBACK_URL_NOT_CONFIGURED" });
  const frontend = new URL(chapaConfig.frontendReturnUrl);
  const callback = new URL(chapaConfig.callbackUrl);
  if (callback.protocol !== "https:" || ["localhost", "127.0.0.1", "::1"].includes(callback.hostname))
    throw Object.assign(new Error("Chapa server callback URL must be a public HTTPS URL"), { statusCode: 503, code: "CHAPA_CALLBACK_URL_NOT_PUBLIC" });
  if (frontend.origin === callback.origin && frontend.pathname === callback.pathname)
    throw Object.assign(new Error("Chapa callback and frontend return URLs must be different"), { statusCode: 500, code: "CHAPA_URLS_MUST_DIFFER" });
  if (returnPath) frontend.pathname = returnPath;
  frontend.searchParams.set("reference", merchantReference);
  return frontend.toString();
};
