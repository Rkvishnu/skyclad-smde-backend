import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { AppConfig } from "./types";

export function createDatabase(config: AppConfig): any {
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  const db = new Database(config.dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS extractions (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id),
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_blob BLOB NOT NULL,
      file_hash TEXT NOT NULL,
      prompt_version TEXT NOT NULL,
      document_type TEXT,
      document_name TEXT,
      applicable_role TEXT,
      category TEXT,
      confidence TEXT,
      holder_name TEXT,
      date_of_birth TEXT,
      sirb_number TEXT,
      passport_number TEXT,
      fields_json TEXT NOT NULL,
      validity_json TEXT,
      compliance_json TEXT,
      medical_data_json TEXT,
      flags_json TEXT NOT NULL,
      is_expired INTEGER NOT NULL DEFAULT 0,
      summary TEXT,
      raw_llm_response TEXT,
      processing_time_ms INTEGER,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_extractions_session_hash
      ON extractions(session_id, file_hash);
    CREATE INDEX IF NOT EXISTS idx_extractions_session_created
      ON extractions(session_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_extractions_doc_type_expired
      ON extractions(document_type, is_expired);

    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id),
      extraction_id TEXT NOT NULL REFERENCES extractions(id),
      status TEXT NOT NULL,
      error_code TEXT,
      error_message TEXT,
      retryable INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0,
      queued_at TEXT NOT NULL,
      started_at TEXT,
      completed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_status_queued
      ON jobs(status, queued_at);
    CREATE INDEX IF NOT EXISTS idx_jobs_session_status
      ON jobs(session_id, status);

    CREATE TABLE IF NOT EXISTS validations (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id),
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_validations_session_created
      ON validations(session_id, created_at DESC);
  `);

  return db;
}
