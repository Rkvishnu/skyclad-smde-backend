import { ExtractionRecord } from "./types";

export function serializeExtraction(record: ExtractionRecord) {
  return {
    id: record.id,
    sessionId: record.sessionId,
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
    fields: record.fields,
    validity: record.validity,
    compliance: record.compliance,
    medicalData: record.medicalData,
    flags: record.flags,
    isExpired: record.isExpired,
    processingTimeMs: record.processingTimeMs,
    summary: record.summary,
    promptVersion: record.promptVersion,
    status: record.status,
    createdAt: record.createdAt
  };
}
