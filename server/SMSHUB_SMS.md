# SMSHub notification setup

The KOT READY SMS integration uses SMSHub's Ethiopia API. SMSHub accepts Ethio Telecom (`09…`) and Safaricom (`07…`) numbers and normalizes `09xxxxxxxx`, `07xxxxxxxx`, `251…`, and `+251…` inputs.

Set these server-side environment variables; never expose them to the React app:

```env
SMS_ENABLED=true
SMS_PROVIDER=smshub
SMSHUB_API_KEY=sk_live_your_key
SMSHUB_BASE_URL=https://api.smshub.et
SMSHUB_TEST_MODE=false
SMS_MAX_ATTEMPTS=4
```

Create and verify an SMSHub account, complete KYC, obtain the secret API key, and validate the message with `POST https://api.smshub.et/api/test` before enabling real delivery. Use `SMSHUB_TEST_MODE=true` for server-side validation without sending or consuming credits.

The worker sends `POST /api/sms` with `Authorization: Bearer <SMSHUB_API_KEY>` and JSON `{ "msisdn": "...", "text": "..." }`. A successful response is accepted as queued by SMSHub and stored as `SENT`; provider message/request IDs are retained for operational tracing. Delivery receipts are not claimed by this integration.

The application stores an SMS outbox record for every KOT READY event. It retains `QUEUED`, `SENDING`, `SENT`, or `FAILED` state, bounded retry metadata, and a deduplication key. Missing assignments, missing/invalid phone numbers, disabled SMS, and configuration errors are recorded as non-retryable failures and never affect the KOT READY transaction or in-app notification.
