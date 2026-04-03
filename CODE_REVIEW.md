# Summary

Thanks for pushing the first pass. The endpoint proves the basic LLM round-trip, but I would not merge this PR yet because it has several production blockers around security, reliability, and data handling. The main concerns are: hardcoded credentials, no durable persistence, no timeout or malformed-JSON recovery, broad prompt quality, and saving PII-bearing files to disk without a retention policy. I left specific comments below with the intent of helping you turn this prototype into something we can safely build on.

## Review Comments

`src/routes/extract.ts:7`

Hardcoding the Anthropic API key in source is a merge blocker. Secrets must come from environment variables or a secret manager, otherwise they leak through git history, local screenshots, and logs. Even if this is a temporary prototype, we should build the habit now because rotating exposed keys later is costly.

`src/routes/extract.ts:8`

Creating the client at module scope with a single provider and model makes the route hard to test and hard to swap. The assignment requires the provider and model to be configurable without code changes, so this should be injected from config rather than pinned directly in the route.

`src/routes/extract.ts:17`

`fs.readFileSync` blocks the Node event loop for the full file read. That is survivable in a toy script, but on an API server it means one slow request can degrade other in-flight requests. Prefer non-blocking IO or, even better here, use the in-memory buffer from the upload middleware if that is enough for the LLM call.

`src/routes/extract.ts:21`

Saving the raw upload permanently to `./uploads` needs much more thought before we do it. These documents contain PII and medical data, so writing them to local disk without encryption, retention rules, access controls, or a cleanup job creates a real compliance risk. Teaching point: for sensitive-document systems, “so we don’t lose them” is not sufficient justification for storage. We need to decide where the source of truth lives, how long we retain it, and who is allowed to read it.

`src/routes/extract.ts:23`

`claude-opus-4-6` is an expensive default for a high-volume extraction endpoint, especially without any benchmark evidence recorded in the PR. For extraction pipelines we usually start with the cheapest model that reliably meets quality targets, then escalate only if accuracy data justifies the cost.

`src/routes/extract.ts:37`

The prompt is too broad: “Extract all information from this maritime document and return as JSON.” That invites schema drift and inconsistent outputs between document types. We should give the model an explicit taxonomy, an output contract, and instructions for confidence and flags. Otherwise the parsing and downstream validation layers will be unstable.

`src/routes/extract.ts:42`

`JSON.parse(response.content[0].text)` assumes the model returns clean JSON every time. That is one of the main failure modes in LLM integrations. We need boundary-based extraction at minimum, plus a repair pass when the first parse fails, and we should always persist the raw model response for debugging.

`src/routes/extract.ts:45`

`global.extractions` is not a safe persistence mechanism. It disappears on restart, does not support concurrent workers, and makes it impossible to deduplicate or audit prior results. This data belongs in the database from the first version of the service.

`src/routes/extract.ts:48`

The error handling is too generic for an endpoint that depends on an external AI provider. We need structured error codes, timeout handling, and a distinction between retryable failures and permanent validation failures. Logging the raw error to stdout is also not enough for observability when debugging real user uploads.

## Teaching Moment

The biggest backend lesson in this PR is that “it worked on one file” is not the bar for merging an LLM endpoint. With external AI systems, the first design question is not just “can I get a good answer?” but “what happens when the provider is slow, returns malformed output, or the process restarts halfway through?” If you design those failure paths up front, the happy path usually becomes cleaner too.
