import { buildChapaFrontendReturnUrl, chapaConfig } from '../config/chapa.js';

const providerError = (message, statusCode = 502, details = {}) =>
  Object.assign(new Error(message), {
    statusCode,
    code: details.code || (statusCode >= 500 ? "PROVIDER_VERIFICATION_UNAVAILABLE" : "PROVIDER_REJECTED"),
    providerStatusCode: details.providerStatusCode ?? null,
    providerMessage: details.providerMessage ?? null,
  });

const safeProviderMessage = (body) => {
  const value = body?.message || body?.error || body?.data?.message;
  return typeof value === 'string' ? value.slice(0, 300) : null;
};

const isUnpaidVerification = (response, body) =>
  response.status === 404 && /payment not paid|not paid yet/i.test(String(body?.message || body?.error || ""));

const request = async (url, options = {}) => {
  if (!chapaConfig.secretKey)
    throw providerError('Chapa is not configured', 503);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), chapaConfig.timeoutMs);
  try {
    const response = await fetch(`${chapaConfig.baseUrl}${url}`, {
      ...options,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${chapaConfig.secretKey}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
    let body;
    try {
      body = await response.json();
    } catch (_error) {
      console.error('Chapa provider returned invalid JSON', {
        path: url,
        providerStatusCode: response.status,
      });
      throw providerError('Chapa returned an invalid response', 502, {
        providerStatusCode: response.status,
      });
    }
    const providerMessage = safeProviderMessage(body);
    const providerStatus = String(body?.status || '').toLowerCase();
    if (isUnpaidVerification(response, body)) {
      return { ...body, _chapaPending: true };
    }
    if (
      !response.ok ||
      providerStatus === 'failed' ||
      providerStatus === 'error'
    ) {
      console.error('Chapa provider rejected request', {
        path: url,
        providerStatusCode: response.status,
        providerMessage,
      });
      throw providerError('Chapa payment provider rejected the request', 502, {
        providerStatusCode: response.status,
        providerMessage,
      });
    }
    return body;
  } catch (error) {
    if (error.name === 'AbortError')
      throw providerError('Chapa request timed out', 504);
    if (error.statusCode) throw error;
    throw providerError('Unable to reach Chapa', 502);
  } finally {
    clearTimeout(timer);
  }
};

export const initializeChapaPayment = ({
  amount,
  merchantReference,
  customer,
  meta,
  returnPath = null,
}) =>
  request('/v1/transaction/initialize', {
    method: 'POST',
    body: JSON.stringify({
      amount,
      currency: 'ETB',
      tx_ref: merchantReference,
      ...(customer?.email ? { email: customer.email } : {}),
      first_name: customer?.first_name || "Guest",
      last_name: customer?.last_name || "Guest",
      ...(customer?.phone_number ? { phone_number: customer.phone_number } : {}),
      ...(chapaConfig.callbackUrl
        ? { callback_url: chapaConfig.callbackUrl }
        : {}),
      return_url: buildChapaFrontendReturnUrl(merchantReference, returnPath),
      meta,
    }),
  });

export const verifyChapaPayment = (txRef) =>
  request(`/v1/transaction/verify/${encodeURIComponent(txRef)}`, {
    method: 'GET',
  });

export const extractCheckoutUrl = (body) => {
  const value = body?.data?.checkout_url || body?.checkout_url || null;
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
};
export const extractVerificationData = (body) => body?.data || body || {};
export const extractProviderTransactionReference = (body) => {
  const value = body?.data?.tx_ref || body?.tx_ref;
  return typeof value === "string" && value.length > 0 ? value : null;
};
