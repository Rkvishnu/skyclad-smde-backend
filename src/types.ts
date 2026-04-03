export type DocumentCategory =
  | "IDENTITY"
  | "CERTIFICATION"
  | "STCW_ENDORSEMENT"
  | "MEDICAL"
  | "TRAINING"
  | "FLAG_STATE"
  | "OTHER";

export type ApplicableRole = "DECK" | "ENGINE" | "BOTH" | "N/A";
export type Confidence = "HIGH" | "MEDIUM" | "LOW";
export type FieldImportance = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export type FieldStatus = "OK" | "EXPIRED" | "WARNING" | "MISSING" | "N/A";
export type FlagSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export type ExtractionStatus = "COMPLETE" | "FAILED";
export type JobStatus = "QUEUED" | "PROCESSING" | "COMPLETE" | "FAILED";
export type ValidationOverallStatus = "APPROVED" | "CONDITIONAL" | "REJECTED";
export type HealthStatus = "OK" | "WARN" | "CRITICAL";

export interface ExtractedField {
  key: string;
  label: string;
  value: string;
  importance: FieldImportance;
  status: FieldStatus;
}

export interface Validity {
  dateOfIssue: string | null;
  dateOfExpiry: string | null;
  isExpired: boolean;
  daysUntilExpiry: number | null;
  revalidationRequired: boolean | null;
}

export interface Compliance {
  issuingAuthority: string | null;
  regulationReference: string | null;
  imoModelCourse: string | null;
  recognizedAuthority: boolean | null;
  limitations: string | null;
}

export interface MedicalData {
  fitnessResult: "FIT" | "UNFIT" | "N/A";
  drugTestResult: "NEGATIVE" | "POSITIVE" | "N/A";
  restrictions: string | null;
  specialNotes: string | null;
  expiryDate: string | null;
}

export interface ExtractionFlag {
  severity: FlagSeverity;
  message: string;
}

export interface Detection {
  documentType: string;
  documentName: string;
  category: DocumentCategory;
  applicableRole: ApplicableRole;
  isRequired: boolean;
  confidence: Confidence;
  detectionReason: string;
}

export interface ExtractionPayload {
  detection: Detection;
  holder: {
    fullName: string | null;
    dateOfBirth: string | null;
    nationality: string | null;
    passportNumber: string | null;
    sirbNumber: string | null;
    rank: string | null;
    photo: "PRESENT" | "ABSENT";
  };
  fields: ExtractedField[];
  validity: Validity;
  compliance: Compliance;
  medicalData: MedicalData;
  flags: ExtractionFlag[];
  summary: string;
}

export interface ExtractionRecord {
  id: string;
  sessionId: string;
  fileName: string;
  mimeType: string;
  fileHash: string;
  promptVersion: string;
  documentType: string | null;
  documentName: string | null;
  applicableRole: ApplicableRole | null;
  category: DocumentCategory | null;
  confidence: Confidence | null;
  holderName: string | null;
  dateOfBirth: string | null;
  sirbNumber: string | null;
  passportNumber: string | null;
  fields: ExtractedField[];
  validity: Validity | null;
  compliance: Compliance | null;
  medicalData: MedicalData | null;
  flags: ExtractionFlag[];
  isExpired: boolean;
  summary: string | null;
  rawLlmResponse: string | null;
  processingTimeMs: number | null;
  status: ExtractionStatus;
  createdAt: string;
}

export interface ExtractionResponse extends ExtractionRecord {
  complianceReport?: Record<string, unknown>;
}

export interface JobRecord {
  id: string;
  sessionId: string;
  extractionId: string;
  status: JobStatus;
  errorCode: string | null;
  errorMessage: string | null;
  retryable: boolean;
  attempts: number;
  queuedAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface ValidationResult {
  sessionId: string;
  holderProfile: Record<string, unknown>;
  consistencyChecks: Array<Record<string, unknown>>;
  missingDocuments: Array<Record<string, unknown>>;
  expiringDocuments: Array<Record<string, unknown>>;
  medicalFlags: Array<Record<string, unknown>>;
  overallStatus: ValidationOverallStatus;
  overallScore: number;
  summary: string;
  recommendations: string[];
  validatedAt: string;
}

export interface AppConfig {
  port: number;
  llmProvider: string;
  llmModel: string;
  llmApiKey: string;
  llmBaseUrl?: string;
  dbPath: string;
  queuePollMs: number;
  maxFileBytes: number;
  rateLimitPerMinute: number;
  defaultMode: "sync" | "async";
  syncForceAsyncBytes: number;
  syncForceAsyncQueueDepth: number;
}
