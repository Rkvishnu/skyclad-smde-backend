import express from "express";
import multer from "multer";
import { loadConfig } from "./config";
import { createDatabase } from "./db";
import { toErrorPayload, AppError } from "./errors";
import { createLlmProvider } from "./llm";
import { InMemoryRateLimiter } from "./rateLimiter";
import { ExtractionRepository, JobRepository, SessionRepository, ValidationRepository } from "./repositories";
import { ExtractionService } from "./services/extractionService";
import { QueueWorker } from "./services/worker";
import { serializeExtraction } from "./serializers";
import { AppConfig } from "./types";
import { LlmProvider } from "./llm/provider";

const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "application/pdf"]);

export function createApp(options?: { config?: AppConfig; provider?: LlmProvider }) {
  const config = options?.config ?? loadConfig();
  const db = createDatabase(config);
  const sessions = new SessionRepository(db);
  const extractions = new ExtractionRepository(db);
  const jobs = new JobRepository(db);
  const validations = new ValidationRepository(db);
  const provider = options?.provider ?? createLlmProvider(config);
  const extractionService = new ExtractionService(sessions, extractions, jobs, validations, provider);
  const worker = new QueueWorker(jobs, extractions, extractionService, config.queuePollMs);
  const rateLimiter = new InMemoryRateLimiter(config.rateLimitPerMinute, 60_000);

  const app = express();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxFileBytes }
  });

  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "OK",
      version: "1.0.0",
      uptime: Math.floor(process.uptime()),
      dependencies: {
        database: "OK",
        llmProvider: config.llmProvider === "mock" || config.llmApiKey ? "OK" : "WARN",
        queue: "OK"
      },
      timestamp: new Date().toISOString()
    });
  });

  app.post("/api/extract", upload.single("document"), async (req, res, next) => {
    try {
      rateLimiter.check(req.ip ?? req.socket.remoteAddress ?? "unknown");

      const file = req.file;
      if (!file) {
        throw new AppError(400, "UNSUPPORTED_FORMAT", "A document file is required");
      }

      if (!ACCEPTED_TYPES.has(file.mimetype)) {
        throw new AppError(400, "UNSUPPORTED_FORMAT", "File type not accepted");
      }

      const sessionId = extractionService.resolveSessionId(
        typeof req.body.sessionId === "string" ? req.body.sessionId : undefined
      );

      const created = extractionService.createExtractionRecord({
        sessionId,
        fileBuffer: file.buffer,
        fileName: file.originalname,
        mimeType: file.mimetype
      });

      if (created.deduplicated) {
        res.setHeader("X-Deduplicated", "true");
        res.status(200).json(serializeExtraction(created.record));
        return;
      }

      const requestedMode = req.query.mode === "async" ? "async" : config.defaultMode;
      const forcedAsync =
        file.size > config.syncForceAsyncBytes || jobs.queuedCount() >= config.syncForceAsyncQueueDepth;
      const mode = forcedAsync ? "async" : requestedMode;

      if (mode === "async") {
        const job = extractionService.enqueue(created.record.id, sessionId);
        res.status(202).json({
          jobId: job.id,
          sessionId,
          status: "QUEUED",
          pollUrl: `/api/jobs/${job.id}`,
          estimatedWaitMs: 6000
        });
        return;
      }

      const result = await extractionService.processExtractionWithRepair({
        extractionId: created.record.id,
        fileBuffer: file.buffer,
        fileName: file.originalname,
        mimeType: file.mimetype
      });
      res.status(200).json(serializeExtraction(result));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/jobs/:jobId", (req, res, next) => {
    try {
      res.json(extractionService.getJob(req.params.jobId));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/sessions/:sessionId", (req, res, next) => {
    try {
      res.json(extractionService.getSessionSummary(req.params.sessionId));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/sessions/:sessionId/validate", async (req, res, next) => {
    try {
      res.json(await extractionService.validateSession(req.params.sessionId));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/sessions/:sessionId/report", (req, res, next) => {
    try {
      res.json(extractionService.getReport(req.params.sessionId));
    } catch (error) {
      next(error);
    }
  });

  app.use(
    (
      error: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if ((error as { code?: string }).code === "LIMIT_FILE_SIZE") {
        const payload = toErrorPayload(
          new AppError(413, "FILE_TOO_LARGE", "File exceeds 10MB")
        );
        if (payload.headers) {
          for (const [key, value] of Object.entries(payload.headers)) {
            res.setHeader(key, value);
          }
        }
        res.status(payload.statusCode).json(payload.body);
        return;
      }

      const payload = toErrorPayload(error);
      if (payload.headers) {
        for (const [key, value] of Object.entries(payload.headers)) {
          res.setHeader(key, value);
        }
      }
      res.status(payload.statusCode).json(payload.body);
    }
  );

  worker.start();

  return { app, worker, db };
}
