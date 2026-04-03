import fs from "fs";
import { afterEach, describe, expect, it } from "vitest";
import { createDatabase } from "./db";
import { MockLlmProvider } from "./llm/mockProvider";
import { ExtractionRepository, JobRepository, SessionRepository, ValidationRepository } from "./repositories";
import { ExtractionService } from "./services/extractionService";
import { QueueWorker } from "./services/worker";
import { successfulExtractionResponse, validationResponse } from "./test/fixtures";

function testDbPath(name: string): string {
  return `/tmp/${name}`;
}

describe("extraction service", () => {
  const cleanup: Array<() => void> = [];

  afterEach(() => {
    while (cleanup.length) {
      cleanup.pop()?.();
    }
  });

  it("deduplicates repeated uploads in the same session", async () => {
    const dbPath = testDbPath("smde-service-dedupe.db");
    const db = createDatabase({
      port: 0,
      llmProvider: "mock",
      llmModel: "mock-vision",
      llmApiKey: "",
      dbPath,
      queuePollMs: 20,
      maxFileBytes: 10 * 1024 * 1024,
      rateLimitPerMinute: 10,
      defaultMode: "sync",
      syncForceAsyncBytes: 10_000_000,
      syncForceAsyncQueueDepth: 10
    });
    cleanup.push(() => db.close());
    cleanup.push(() => fs.rmSync(dbPath, { force: true }));

    const service = new ExtractionService(
      new SessionRepository(db),
      new ExtractionRepository(db),
      new JobRepository(db),
      new ValidationRepository(db),
      new MockLlmProvider({ extract: async () => successfulExtractionResponse })
    );

    const sessionId = service.resolveSessionId();
    const first = service.createExtractionRecord({
      sessionId,
      fileName: "one.png",
      mimeType: "image/png",
      fileBuffer: Buffer.from("same-file")
    });

    expect(first.deduplicated).toBe(false);

    const result = await service.processExtractionWithRepair({
      extractionId: first.record.id,
      fileName: "one.png",
      mimeType: "image/png",
      fileBuffer: Buffer.from("same-file")
    });

    expect(result.documentType).toBe("PEME");

    const second = service.createExtractionRecord({
      sessionId,
      fileName: "two.png",
      mimeType: "image/png",
      fileBuffer: Buffer.from("same-file")
    });

    expect(second.deduplicated).toBe(true);
    expect(second.record.id).toBe(first.record.id);
  });

  it("processes queued work through the worker", async () => {
    const dbPath = testDbPath("smde-service-worker.db");
    const db = createDatabase({
      port: 0,
      llmProvider: "mock",
      llmModel: "mock-vision",
      llmApiKey: "",
      dbPath,
      queuePollMs: 20,
      maxFileBytes: 10 * 1024 * 1024,
      rateLimitPerMinute: 10,
      defaultMode: "async",
      syncForceAsyncBytes: 10_000_000,
      syncForceAsyncQueueDepth: 10
    });
    cleanup.push(() => db.close());
    cleanup.push(() => fs.rmSync(dbPath, { force: true }));

    const sessions = new SessionRepository(db);
    const extractions = new ExtractionRepository(db);
    const jobs = new JobRepository(db);
    const validations = new ValidationRepository(db);
    const service = new ExtractionService(
      sessions,
      extractions,
      jobs,
      validations,
      new MockLlmProvider({ extract: async () => successfulExtractionResponse })
    );
    const worker = new QueueWorker(jobs, extractions, service, 20);
    cleanup.push(() => worker.stop());

    const sessionId = service.resolveSessionId();
    const created = service.createExtractionRecord({
      sessionId,
      fileName: "cert.pdf",
      mimeType: "application/pdf",
      fileBuffer: Buffer.from("queued-file")
    });
    const job = service.enqueue(created.record.id, sessionId);

    worker.start();
    await new Promise((resolve) => setTimeout(resolve, 100));

    const status = service.getJob(job.id) as { status: string; result?: { documentType: string } };
    expect(status.status).toBe("COMPLETE");
    expect(status.result?.documentType).toBe("PEME");
  });

  it("validates a session after multiple completed extractions", async () => {
    const dbPath = testDbPath("smde-service-validation.db");
    const db = createDatabase({
      port: 0,
      llmProvider: "mock",
      llmModel: "mock-vision",
      llmApiKey: "",
      dbPath,
      queuePollMs: 20,
      maxFileBytes: 10 * 1024 * 1024,
      rateLimitPerMinute: 10,
      defaultMode: "sync",
      syncForceAsyncBytes: 10_000_000,
      syncForceAsyncQueueDepth: 10
    });
    cleanup.push(() => db.close());
    cleanup.push(() => fs.rmSync(dbPath, { force: true }));

    const provider = new MockLlmProvider({
      extract: async () => successfulExtractionResponse,
      validate: async (sessionId) => {
        const parsed = JSON.parse(validationResponse) as Record<string, unknown>;
        parsed.sessionId = sessionId;
        return JSON.stringify(parsed);
      }
    });
    const service = new ExtractionService(
      new SessionRepository(db),
      new ExtractionRepository(db),
      new JobRepository(db),
      new ValidationRepository(db),
      provider
    );

    const sessionId = service.resolveSessionId();
    const first = service.createExtractionRecord({
      sessionId,
      fileName: "a.png",
      mimeType: "image/png",
      fileBuffer: Buffer.from("doc-a")
    });
    await service.processExtractionWithRepair({
      extractionId: first.record.id,
      fileName: "a.png",
      mimeType: "image/png",
      fileBuffer: Buffer.from("doc-a")
    });

    const second = service.createExtractionRecord({
      sessionId,
      fileName: "b.png",
      mimeType: "image/png",
      fileBuffer: Buffer.from("doc-b")
    });
    await service.processExtractionWithRepair({
      extractionId: second.record.id,
      fileName: "b.png",
      mimeType: "image/png",
      fileBuffer: Buffer.from("doc-b")
    });

    const validation = await service.validateSession(sessionId);
    expect(validation.overallStatus).toBe("APPROVED");
    expect(validation.sessionId).toBe(sessionId);
  });
});
