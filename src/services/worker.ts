import { AppError } from "../errors";
import { ExtractionService } from "./extractionService";
import { ExtractionRepository, JobRepository } from "../repositories";

export class QueueWorker {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly jobs: JobRepository,
    private readonly extractions: ExtractionRepository,
    private readonly extractionService: ExtractionService,
    private readonly pollMs: number
  ) {}

  start() {
    this.timer = setInterval(() => void this.tick(), this.pollMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick() {
    const job = this.jobs.claimNext();
    if (!job) {
      return;
    }

    const payload = this.extractions.getFilePayload(job.extractionId);
    if (!payload) {
      this.jobs.markFailed(job.id, "INTERNAL_ERROR", "Worker payload not available", false);
      return;
    }

    try {
      await this.extractionService.processExtractionWithRepair({
        extractionId: job.extractionId,
        fileBuffer: payload.fileBuffer,
        fileName: payload.fileName,
        mimeType: payload.mimeType
      });
      this.jobs.markComplete(job.id);
    } catch (error) {
      const appError =
        error instanceof AppError
          ? error
          : new AppError(500, "INTERNAL_ERROR", "Async extraction failed");
      this.jobs.markFailed(job.id, appError.code, appError.message, appError.code !== "INTERNAL_ERROR");
    }
  }
}
