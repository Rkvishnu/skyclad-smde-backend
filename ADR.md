# ADR

## Question 1: Sync vs Async

Async should be the production default. LLM extraction is the slowest and least predictable step in the system, so defaulting to async keeps API latency stable, prevents reverse-proxy timeouts, and gives us a durable state machine for retries and observability. I kept sync mode because it is useful for demos, small documents, and tightly controlled internal workflows, but I would treat it as an optimization, not the primary contract.

I would force async regardless of the requested mode once either threshold is crossed: file size above 2MB or queued depth at 3 or more jobs. Size is a proxy for OCR and upload overhead; queue depth is a proxy for user-visible contention. In a real deployment I would tune those numbers from latency percentiles rather than hardcode them forever.

## Question 2: Queue Choice

I used a database-backed polling queue in SQLite. The point was not peak throughput; it was durable job state with minimal setup so the repository can run locally in minutes. Jobs transition through `QUEUED -> PROCESSING -> COMPLETE|FAILED`, and the uploaded bytes are stored with the extraction record so a restart does not orphan queued work.

If this needed to handle 500 concurrent extractions per minute, I would move to PostgreSQL plus `pg-boss` or Redis plus BullMQ. At that scale I want explicit leasing, backoff controls, worker concurrency, and better operational introspection. The current approach fails under heavy write contention, wastes cycles polling, and offers only coarse scheduling fairness.

## Question 3: LLM Provider Abstraction

I built a small provider interface instead of binding the service directly to one SDK. That decision is justified because the assignment explicitly requires provider, model, and key to be swappable by environment variable. The interface is intentionally narrow:

- `extractDocument({ prompt, document, timeoutMs })`
- `repairJson({ rawResponse, timeoutMs })`
- `validateSession({ prompt, sessionId, timeoutMs })`

That keeps the application logic focused on extraction reliability, while provider-specific request shaping lives behind the adapter. I did not over-generalize beyond the operations this service actually needs.

## Question 4: Schema Design

The risk of stuffing dynamic data into JSON columns is that they become an opaque blob: hard to index, hard to validate consistently, and easy to let drift between prompt versions. It works for early flexibility, but it becomes painful when product starts asking operational questions across the fleet.

If we needed full-text search across extracted values, I would add a normalized `extraction_fields` table with one row per field: `extraction_id`, `key`, `label`, `value`, `importance`, `status`. That supports indexing and text search cleanly. If we needed queries such as "all sessions where any document has an expired COC", I would keep `document_type`, `is_expired`, `session_id`, and expiry date as first-class indexed columns, exactly because those are stable query dimensions and should not require JSON scans.

## Question 5: What I Skipped

I deliberately skipped object storage for uploaded files. SQLite BLOB storage is acceptable for a take-home and keeps the queue durable, but production should move payloads to encrypted object storage and keep only metadata plus references in the database.

I skipped authentication and authorization. They matter, but they are orthogonal to the extraction pipeline and would consume time better spent proving queue durability, LLM reliability, and report design.

I skipped distributed rate limiting. The in-memory limiter satisfies the endpoint contract, but it is not suitable for multi-instance deployments. Production should move this to Redis or the API gateway.

I also skipped webhook delivery, metrics, and dead-letter retry tooling. Those are important production concerns, but they are second-order compared with getting the extraction lifecycle, persistence model, and error handling correct first.
