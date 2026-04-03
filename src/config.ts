import path from "path";
import dotenv from "dotenv";
import { AppConfig } from "./types";

dotenv.config();

export function loadConfig(): AppConfig {
  return {
    port: Number(process.env.PORT ?? 3000),
    llmProvider: process.env.LLM_PROVIDER ?? "mock",
    llmModel: process.env.LLM_MODEL ?? "mock-vision",
    llmApiKey: process.env.LLM_API_KEY ?? "",
    llmBaseUrl: process.env.LLM_BASE_URL,
    dbPath: process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "smde.db"),
    queuePollMs: Number(process.env.QUEUE_POLL_MS ?? 1000),
    maxFileBytes: 10 * 1024 * 1024,
    rateLimitPerMinute: Number(process.env.RATE_LIMIT_PER_MINUTE ?? 10),
    defaultMode: process.env.DEFAULT_EXTRACT_MODE === "async" ? "async" : "sync",
    syncForceAsyncBytes: Number(process.env.SYNC_FORCE_ASYNC_BYTES ?? 2_000_000),
    syncForceAsyncQueueDepth: Number(process.env.SYNC_FORCE_ASYNC_QUEUE_DEPTH ?? 3)
  };
}
