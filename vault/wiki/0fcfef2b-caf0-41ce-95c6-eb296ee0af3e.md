# Ollama · Balance

来源页 · 2026-12-07T18:30:01.907Z

The included period follows your plan's monthly reset schedule, including for annual subscriptions. Period timestamps are in UTC, with `from` inclusive and `until` exclusive.

`remaining_percent` ranges from `0` to `100`; `75` means 75% remains. `resets_at` is the next reset time in UTC.

This endpoint allows 10 requests per minute per user, shared across API keys and devices. We recommend polling once per minute. A `429` response includes a `Retry-After` header with the number of seconds to wait before retrying.

## 来源

**[Ollama · Balance（公开资料笔记）](../raw/bc4c6f0e-ab05-4d79-b5a0-a9c8ca339ae9.md)**
