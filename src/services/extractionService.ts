import { v4 as uuidv4 } from "uuid";
import { EXTRACTION_PROMPT, EXTRACTION_PROMPT_VERSION } from "../constants";
import { AppError } from "../errors";
import { LlmProvider } from "../llm/provider";
import { ExtractionRepository, JobRepository, SessionRepository, ValidationRepository } from "../repositories";
import { serializeExtraction } from "../serializers";
import { extractionPayloadSchema, validationResultSchema } from "../validation/schema";
import { ExtractionPayload, ExtractionRecord, ValidationResult } from "../types";
import { sha256 } from "../utils/hash";
import { parseJsonWithBoundaryRecovery } from "../utils/json";
import { deriveOverallHealth } from "../utils/report";
import { nowIso } from "../utils/time";

function buildFocusedPrompt(fileName: string, mimeType: string): string {
  return `${EXTRACTION_PROMPT}

Additional extraction hints:
- File name: ${fileName}
- MIME type: ${mimeType}
- If the document type is unclear, use these hints to improve classification.`;
}

function buildValidationPrompt(sessionId: string, extractions: ExtractionRecord[]): string {
  return `You are a maritime compliance reviewer evaluating a single seafarer session.

Your task:
1. Infer the holder profile across the provided documents.
2. Check consistency of core identity fields across documents.
3. Identify missing required documents based on what is present, the detected role, and the extracted evidence.
4. Identify expiring or expired documents.
5. Identify medical risks or restrictions.
6. Produce a hiring recommendation grounded only in the supplied records.

Rules:
- Use only the provided data. Do not invent missing fields.
- If evidence is ambiguous, mark it as a warning rather than a hard failure.
- Prefer conservative compliance decisions.
- Return only valid JSON matching the schema below.

Schema:
{
  "sessionId": "${sessionId}",
  "holderProfile": {},
  "consistencyChecks": [{ "field": "fullName", "status": "MATCH | MISMATCH | INSUFFICIENT_DATA", "details": "..." }],
  "missingDocuments": [{ "documentType": "COC", "reason": "..." }],
  "expiringDocuments": [{ "documentType": "PEME", "expiryDate": "DD/MM/YYYY", "daysUntilExpiry": 12 }],
  "medicalFlags": [{ "severity": "HIGH", "message": "..." }],
  "overallStatus": "APPROVED | CONDITIONAL | REJECTED",
  "overallScore": 0,
  "summary": "...",
  "recommendations": ["...", "..."],
  "validatedAt": "${nowIso()}"
}

Session data:
${JSON.stringify(
    extractions.map((record) => ({
      id: record.id,
      fileName: record.fileName,
      documentType: record.documentType,
      documentName: record.documentName,
      applicableRole: record.applicableRole,
      category: record.category,
      confidence: record.confidence,
      holderName: record.holderName,
      dateOfBirth: record.dateOfBirth,
      sirbNumber: record.sirbNumber,
      passportNumber: record.passportNumber,
      validity: record.validity,
      medicalData: record.medicalData,
      flags: record.flags,
      summary: record.summary,
      status: record.status
    })),
    null,
    2
  )}`;
}

function materializeExtraction(
  existing: ExtractionRecord,
  payload: ExtractionPayload,
  rawLlmResponse: string,
  processingTimeMs: number,
  status: ExtractionRecord["status"]
): Partial<ExtractionRecord> {
  return {
    documentType: payload.detection.documentType,
    documentName: payload.detection.documentName,
    applicableRole: payload.detection.applicableRole,
    category: payload.detection.category,
    confidence: payload.detection.confidence,
    holderName: payload.holder.fullName,
    dateOfBirth: payload.holder.dateOfBirth,
    sirbNumber: payload.holder.sirbNumber,
    passportNumber: payload.holder.passportNumber,
    fields: payload.fields,
    validity: payload.validity,
    compliance: payload.compliance,
    medicalData: payload.medicalData,
    flags: payload.flags,
    isExpired: payload.validity.isExpired,
    summary: payload.summary,
    rawLlmResponse,
    processingTimeMs,
    status,
    promptVersion: existing.promptVersion
  };
}

export class ExtractionService {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly extractions: ExtractionRepository,
    private readonly jobs: JobRepository,
    private readonly validations: ValidationRepository,
    private readonly provider: LlmProvider
  ) {}

  resolveSessionId(sessionId?: string): string {
    if (!sessionId) {
      return this.sessions.create();
    }

    if (!this.sessions.exists(sessionId)) {
      throw new AppError(404, "SESSION_NOT_FOUND", "Session ID does not exist");
    }

    return sessionId;
  }

  createExtractionRecord(params: {
    sessionId: string;
    fileName: string;
    mimeType: string;
    fileBuffer: Buffer;
  }): { record: ExtractionRecord; deduplicated: boolean } {
    const fileHash = sha256(params.fileBuffer);
    const existing = this.extractions.getBySessionAndHash(params.sessionId, fileHash);

    if (existing) {
      return { record: existing, deduplicated: true };
    }

    const record = this.extractions.createPending({
      id: uuidv4(),
      sessionId: params.sessionId,
      fileName: params.fileName,
      mimeType: params.mimeType,
      fileBlob: params.fileBuffer,
      fileHash,
      promptVersion: EXTRACTION_PROMPT_VERSION
    });

    return { record, deduplicated: false };
  }

  enqueue(extractionId: string, sessionId: string) {
    return this.jobs.create({ extractionId, sessionId });
  }

  async processExtractionWithRepair(params: {
    extractionId: string;
    fileName: string;
    mimeType: string;
    fileBuffer: Buffer;
  }): Promise<ExtractionRecord> {
    const existing = this.extractions.getById(params.extractionId);
    if (!existing) {
      throw new Error(`Extraction ${params.extractionId} not found`);
    }

    const started = Date.now();
    const base64Data = params.fileBuffer.toString("base64");
    let rawResponse = "";

    try {
      rawResponse = await this.provider.extractDocument({
        prompt: EXTRACTION_PROMPT,
        document: { mimeType: params.mimeType, fileName: params.fileName, base64Data },
        timeoutMs: 30_000
      });

      let payload: ExtractionPayload;

      try {
        payload = extractionPayloadSchema.parse(parseJsonWithBoundaryRecovery(rawResponse));
      } catch {
        const repaired = await this.provider.repairJson({
          rawResponse,
          timeoutMs: 30_000
        });
        rawResponse = repaired;
        payload = extractionPayloadSchema.parse(parseJsonWithBoundaryRecovery(repaired));
      }

      if (payload.detection.confidence === "LOW") {
        const retried = await this.provider.extractDocument({
          prompt: buildFocusedPrompt(params.fileName, params.mimeType),
          document: { mimeType: params.mimeType, fileName: params.fileName, base64Data },
          timeoutMs: 30_000
        });

        try {
          const retryPayload = extractionPayloadSchema.parse(parseJsonWithBoundaryRecovery(retried));
          if (retryPayload.detection.confidence !== "LOW") {
            payload = retryPayload;
            rawResponse = retried;
          }
        } catch {
          // Keep the first successful payload if the low-confidence retry is worse.
        }
      }

      return this.extractions.updateResult(
        params.extractionId,
        materializeExtraction(existing, payload, rawResponse, Date.now() - started, "COMPLETE")
      );
    } catch (error) {
      const failed = this.extractions.updateResult(params.extractionId, {
        rawLlmResponse: rawResponse || String((error as Error)?.message ?? error),
        processingTimeMs: Date.now() - started,
        status: "FAILED"
      });

      if ((error as Error).message === "LLM request timed out") {
        throw new AppError(500, "INTERNAL_ERROR", "LLM request timed out", {
          extractionId: failed.id
        });
      }

      throw new AppError(
        422,
        "LLM_JSON_PARSE_FAIL",
        "Document extraction failed after retry. The raw response has been stored for review.",
        { extractionId: failed.id }
      );
    }
  }

  getJob(jobId: string) {
    const job = this.jobs.getById(jobId);
    if (!job) {
      throw new AppError(404, "JOB_NOT_FOUND", "Job ID does not exist");
    }

    if (job.status === "COMPLETE") {
      return {
        jobId: job.id,
        status: job.status,
        extractionId: job.extractionId,
        result: serializeExtraction(this.extractions.getById(job.extractionId)!),
        completedAt: job.completedAt
      };
    }

    if (job.status === "FAILED") {
      return {
        jobId: job.id,
        status: job.status,
        error: job.errorCode,
        message: job.errorMessage,
        failedAt: job.completedAt,
        retryable: job.retryable
      };
    }

    return {
      jobId: job.id,
      status: job.status,
      queuePosition: job.status === "QUEUED" ? this.jobs.getQueuePosition(job.id) : 0,
      startedAt: job.startedAt,
      estimatedCompleteMs: 5000
    };
  }

  getSessionSummary(sessionId: string) {
    if (!this.sessions.exists(sessionId)) {
      throw new AppError(404, "SESSION_NOT_FOUND", "Session ID does not exist");
    }

    const documents = this.extractions.listBySession(sessionId);
    const latestValidation = this.validations.getLatestBySession(sessionId);
    const detectedRole =
      documents.find((doc) => doc.applicableRole === "DECK" || doc.applicableRole === "ENGINE")
        ?.applicableRole ?? "N/A";

    return {
      sessionId,
      documentCount: documents.length,
      detectedRole,
      overallHealth: deriveOverallHealth(documents, latestValidation),
      documents: documents.map((doc) => ({
        id: doc.id,
        fileName: doc.fileName,
        documentType: doc.documentType,
        applicableRole: doc.applicableRole,
        holderName: doc.holderName,
        confidence: doc.confidence,
        isExpired: doc.isExpired,
        flagCount: doc.flags.length,
        criticalFlagCount: doc.flags.filter((flag) => flag.severity === "CRITICAL").length,
        createdAt: doc.createdAt
      })),
      pendingJobs: this.jobs.listPendingBySession(sessionId)
    };
  }

  async validateSession(sessionId: string): Promise<ValidationResult> {
    if (!this.sessions.exists(sessionId)) {
      throw new AppError(404, "SESSION_NOT_FOUND", "Session ID does not exist");
    }

    const extractions = this.extractions.listBySession(sessionId);

    if (extractions.length < 2) {
      throw new AppError(400, "INSUFFICIENT_DOCUMENTS", "At least two documents are required");
    }

    const prompt = buildValidationPrompt(sessionId, extractions);
    const raw = await this.provider.validateSession({ prompt, sessionId, timeoutMs: 30_000 });
    const parsed = validationResultSchema.parse(parseJsonWithBoundaryRecovery(raw));
    return this.validations.create(sessionId, parsed);
  }

  getValidation(sessionId: string): ValidationResult | null {
    return this.validations.getLatestBySession(sessionId);
  }

  getReport(sessionId: string) {
    if (!this.sessions.exists(sessionId)) {
      throw new AppError(404, "SESSION_NOT_FOUND", "Session ID does not exist");
    }

    const documents = this.extractions.listBySession(sessionId);
    const validation = this.validations.getLatestBySession(sessionId);

    return {
      sessionId,
      generatedAt: nowIso(),
      decision: validation?.overallStatus ?? "PENDING_VALIDATION",
      score: validation?.overallScore ?? null,
      holder: {
        inferredName: documents.find((doc) => doc.holderName)?.holderName ?? null,
        inferredDateOfBirth: documents.find((doc) => doc.dateOfBirth)?.dateOfBirth ?? null,
        inferredSirbNumber: documents.find((doc) => doc.sirbNumber)?.sirbNumber ?? null,
        inferredPassportNumber: documents.find((doc) => doc.passportNumber)?.passportNumber ?? null
      },
      documentMatrix: documents.map((doc) => ({
        extractionId: doc.id,
        fileName: doc.fileName,
        documentType: doc.documentType,
        confidence: doc.confidence,
        status: doc.status,
        isExpired: doc.isExpired,
        expiryDate: doc.validity?.dateOfExpiry ?? null,
        flags: doc.flags
      })),
      blockers: [
        ...documents
          .filter((doc) => doc.isExpired)
          .map((doc) => `${doc.fileName} is expired`),
        ...(validation?.missingDocuments ?? []).map((item) => JSON.stringify(item))
      ],
      warnings: [
        ...documents.flatMap((doc) =>
          doc.flags
            .filter((flag) => flag.severity !== "CRITICAL")
            .map((flag) => `${doc.fileName}: ${flag.message}`)
        ),
        ...(validation?.recommendations ?? [])
      ],
      summary: validation?.summary ?? "Validation has not been run for this session yet."
    };
  }
}
