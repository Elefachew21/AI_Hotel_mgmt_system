# AI review analysis configuration

Review analysis is asynchronous and does not change review ratings, moderation status, eligibility, or public aggregates.

By default the server uses the local, deterministic hospitality-topic fallback. To enable an external OpenAI-compatible provider, configure these backend-only variables:

```env
AI_PROVIDER=openai
AI_API_KEY=your_provider_key
AI_MODEL=gpt-4o-mini
AI_BASE_URL=https://api.openai.com/v1/chat/completions
AI_TIMEOUT_MS=10000
```

The API key must never be added to the React client or returned by an endpoint. Provider failures mark the analysis `FAILED`; authorized review moderators can retry it. Analysis records are separate from the original `Review` record and are uniquely keyed by review ID.
