# Smart Maritime Document Extractor

Production-oriented backend service for maritime document extraction, async job handling, and cross-document compliance validation.

## Stack

- Node.js + TypeScript + Express
- SQLite via `better-sqlite3`
- DB-backed polling queue
- Env-driven LLM provider abstraction with a built-in `mock` provider for local runs and tests

## Quick Start

1. `cp .env.example .env`
2. `npm install`
3. `npm run dev`

The service starts on `http://localhost:3000`.

## Required Environment Variables

- `LLM_PROVIDER`
- `LLM_MODEL`
- `LLM_API_KEY`

Optional:

- `LLM_BASE_URL`
- `DATABASE_PATH`
- `QUEUE_POLL_MS`
- `RATE_LIMIT_PER_MINUTE`
- `DEFAULT_EXTRACT_MODE`
- `SYNC_FORCE_ASYNC_BYTES`
- `SYNC_FORCE_ASYNC_QUEUE_DEPTH`

## API Endpoints

- `POST /api/extract?mode=sync|async`
- `GET /api/jobs/:jobId`
- `GET /api/sessions/:sessionId`
- `POST /api/sessions/:sessionId/validate`
- `GET /api/sessions/:sessionId/report`
- `GET /api/health`

## Notes

- Accepted uploads: `image/jpeg`, `image/png`, `application/pdf`
- Max file size: 10MB
- Deduplication is based on SHA-256 within a session
- Async jobs persist metadata and file bytes in SQLite so queued work survives process restarts
- `mock` provider keeps local setup under five minutes; switch providers via env vars without code changes

## Testing

- `npm test`
- `npm run build`
