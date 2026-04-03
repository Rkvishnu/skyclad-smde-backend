import Database from "better-sqlite3";
import { v4 as uuidv4 } from "uuid";
import { nowIso } from "./utils/time";
import { ExtractionRecord, JobRecord, JobStatus, ValidationResult } from "./types";

function parseJson<T>(value: string | null): T | null {
  return value ? (JSON.parse(value) as T) : null;
}

function mapExtraction(row: Record<string, unknown>): ExtractionRecord {
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    fileName: String(row.file_name),
    mimeType: String(row.mime_type),
    fileHash: String(row.file_hash),
    promptVersion: String(row.prompt_version),
    documentType: (row.document_type as string | null) ?? null,
    documentName: (row.document_name as string | null) ?? null,
    applicableRole: (row.applicable_role as ExtractionRecord["applicableRole"]) ?? null,
    category: (row.category as ExtractionRecord["category"]) ?? null,
    confidence: (row.confidence as ExtractionRecord["confidence"]) ?? null,
    holderName: (row.holder_name as string | null) ?? null,
    dateOfBirth: (row.date_of_birth as string | null) ?? null,
    sirbNumber: (row.sirb_number as string | null) ?? null,
    passportNumber: (row.passport_number as string | null) ?? null,
    fields: parseJson(row.fields_json as string) ?? [],
    validity: parseJson(row.validity_json as string),
    compliance: parseJson(row.compliance_json as string),
    medicalData: parseJson(row.medical_data_json as string),
    flags: parseJson(row.flags_json as string) ?? [],
    isExpired: Boolean(row.is_expired),
    summary: (row.summary as string | null) ?? null,
    rawLlmResponse: (row.raw_llm_response as string | null) ?? null,
    processingTimeMs: (row.processing_time_ms as number | null) ?? null,
    status: row.status as ExtractionRecord["status"],
    createdAt: String(row.created_at)
  };
}

function mapJob(row: Record<string, unknown>): JobRecord {
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    extractionId: String(row.extraction_id),
    status: row.status as JobStatus,
    errorCode: (row.error_code as string | null) ?? null,
    errorMessage: (row.error_message as string | null) ?? null,
    retryable: Boolean(row.retryable),
    attempts: Number(row.attempts),
    queuedAt: String(row.queued_at),
    startedAt: (row.started_at as string | null) ?? null,
    completedAt: (row.completed_at as string | null) ?? null
  };
}

export class SessionRepository {
  constructor(private readonly db: any) {}

  create(id = uuidv4()): string {
    this.db.prepare("INSERT INTO sessions (id, created_at) VALUES (?, ?)").run(id, nowIso());
    return id;
  }

  exists(id: string): boolean {
    const row = this.db.prepare("SELECT 1 FROM sessions WHERE id = ?").get(id);
    return Boolean(row);
  }
}

export class ExtractionRepository {
  constructor(private readonly db: any) {}

  createPending(params: {
    id?: string;
    sessionId: string;
    fileName: string;
    mimeType: string;
    fileBlob: Buffer;
    fileHash: string;
    promptVersion: string;
  }): ExtractionRecord {
    const id = params.id ?? uuidv4();
    const createdAt = nowIso();

    this.db
      .prepare(
        `INSERT INTO extractions (
          id, session_id, file_name, mime_type, file_blob, file_hash, prompt_version, fields_json, flags_json, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        params.sessionId,
        params.fileName,
        params.mimeType,
        params.fileBlob,
        params.fileHash,
        params.promptVersion,
        JSON.stringify([]),
        JSON.stringify([]),
        "FAILED",
        createdAt
      );

    return this.getById(id)!;
  }

  updateResult(
    extractionId: string,
    patch: Partial<ExtractionRecord> & { rawLlmResponse?: string | null }
  ): ExtractionRecord {
    const current = this.getById(extractionId);

    if (!current) {
      throw new Error(`Extraction ${extractionId} not found`);
    }

    const merged: ExtractionRecord = {
      ...current,
      ...patch
    };

    this.db
      .prepare(
        `UPDATE extractions SET
          document_type = ?,
          document_name = ?,
          applicable_role = ?,
          category = ?,
          confidence = ?,
          holder_name = ?,
          date_of_birth = ?,
          sirb_number = ?,
          passport_number = ?,
          fields_json = ?,
          validity_json = ?,
          compliance_json = ?,
          medical_data_json = ?,
          flags_json = ?,
          is_expired = ?,
          summary = ?,
          raw_llm_response = ?,
          processing_time_ms = ?,
          status = ?
        WHERE id = ?`
      )
      .run(
        merged.documentType,
        merged.documentName,
        merged.applicableRole,
        merged.category,
        merged.confidence,
        merged.holderName,
        merged.dateOfBirth,
        merged.sirbNumber,
        merged.passportNumber,
        JSON.stringify(merged.fields),
        merged.validity ? JSON.stringify(merged.validity) : null,
        merged.compliance ? JSON.stringify(merged.compliance) : null,
        merged.medicalData ? JSON.stringify(merged.medicalData) : null,
        JSON.stringify(merged.flags),
        merged.isExpired ? 1 : 0,
        merged.summary,
        patch.rawLlmResponse ?? merged.rawLlmResponse,
        merged.processingTimeMs,
        merged.status,
        extractionId
      );

    return this.getById(extractionId)!;
  }

  getById(id: string): ExtractionRecord | null {
    const row = this.db.prepare("SELECT * FROM extractions WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? mapExtraction(row) : null;
  }

  getFilePayload(id: string): { fileBuffer: Buffer; fileName: string; mimeType: string } | null {
    const row = this.db
      .prepare("SELECT file_blob, file_name, mime_type FROM extractions WHERE id = ?")
      .get(id) as { file_blob: Buffer; file_name: string; mime_type: string } | undefined;
    if (!row) {
      return null;
    }

    return {
      fileBuffer: row.file_blob,
      fileName: row.file_name,
      mimeType: row.mime_type
    };
  }

  getBySessionAndHash(sessionId: string, fileHash: string): ExtractionRecord | null {
    const row = this.db
      .prepare("SELECT * FROM extractions WHERE session_id = ? AND file_hash = ? LIMIT 1")
      .get(sessionId, fileHash) as Record<string, unknown> | undefined;
    return row ? mapExtraction(row) : null;
  }

  listBySession(sessionId: string): ExtractionRecord[] {
    return this.db
      .prepare("SELECT * FROM extractions WHERE session_id = ? ORDER BY created_at DESC")
      .all(sessionId)
      .map((row: unknown) => mapExtraction(row as Record<string, unknown>));
  }
}

export class JobRepository {
  constructor(private readonly db: any) {}

  create(params: { sessionId: string; extractionId: string }): JobRecord {
    const id = uuidv4();
    const queuedAt = nowIso();
    this.db
      .prepare(
        `INSERT INTO jobs (
          id, session_id, extraction_id, status, retryable, attempts, queued_at
        ) VALUES (?, ?, ?, 'QUEUED', 0, 0, ?)`
      )
      .run(id, params.sessionId, params.extractionId, queuedAt);
    return this.getById(id)!;
  }

  getById(id: string): JobRecord | null {
    const row = this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? mapJob(row) : null;
  }

  claimNext(): JobRecord | null {
    const next = this.db
      .prepare("SELECT * FROM jobs WHERE status = 'QUEUED' ORDER BY queued_at ASC LIMIT 1")
      .get() as Record<string, unknown> | undefined;

    if (!next) {
      return null;
    }

    this.db
      .prepare(
        `UPDATE jobs
         SET status = 'PROCESSING', started_at = ?, attempts = attempts + 1
         WHERE id = ? AND status = 'QUEUED'`
      )
      .run(nowIso(), next.id);

    return this.getById(String(next.id));
  }

  markComplete(id: string): void {
    this.db
      .prepare("UPDATE jobs SET status = 'COMPLETE', completed_at = ?, retryable = 0 WHERE id = ?")
      .run(nowIso(), id);
  }

  markFailed(id: string, errorCode: string, errorMessage: string, retryable: boolean): void {
    this.db
      .prepare(
        `UPDATE jobs
         SET status = 'FAILED', completed_at = ?, error_code = ?, error_message = ?, retryable = ?
         WHERE id = ?`
      )
      .run(nowIso(), errorCode, errorMessage, retryable ? 1 : 0, id);
  }

  listPendingBySession(sessionId: string): Array<Pick<JobRecord, "id" | "status">> {
    return this.db
      .prepare("SELECT id, status FROM jobs WHERE session_id = ? AND status IN ('QUEUED', 'PROCESSING')")
      .all(sessionId)
      .map((row: unknown) => ({
        id: String((row as Record<string, unknown>).id),
        status: (row as Record<string, unknown>).status as JobStatus
      }));
  }

  getQueuePosition(id: string): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS position
         FROM jobs
         WHERE status = 'QUEUED'
           AND queued_at <= (SELECT queued_at FROM jobs WHERE id = ?)`
      )
      .get(id) as Record<string, unknown>;
    return Number(row.position ?? 0);
  }

  queuedCount(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS count FROM jobs WHERE status = 'QUEUED'").get() as {
      count: number;
    };
    return row.count;
  }
}

export class ValidationRepository {
  constructor(private readonly db: any) {}

  create(sessionId: string, result: ValidationResult): ValidationResult {
    this.db
      .prepare("INSERT INTO validations (id, session_id, result_json, created_at) VALUES (?, ?, ?, ?)")
      .run(uuidv4(), sessionId, JSON.stringify(result), nowIso());
    return result;
  }

  getLatestBySession(sessionId: string): ValidationResult | null {
    const row = this.db
      .prepare("SELECT result_json FROM validations WHERE session_id = ? ORDER BY created_at DESC LIMIT 1")
      .get(sessionId) as { result_json: string } | undefined;
    return row ? (JSON.parse(row.result_json) as ValidationResult) : null;
  }
}
