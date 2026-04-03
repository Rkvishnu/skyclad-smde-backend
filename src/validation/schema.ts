import { z } from "zod";

export const extractionPayloadSchema = z.object({
  detection: z.object({
    documentType: z.string(),
    documentName: z.string(),
    category: z.enum([
      "IDENTITY",
      "CERTIFICATION",
      "STCW_ENDORSEMENT",
      "MEDICAL",
      "TRAINING",
      "FLAG_STATE",
      "OTHER"
    ]),
    applicableRole: z.enum(["DECK", "ENGINE", "BOTH", "N/A"]),
    isRequired: z.boolean(),
    confidence: z.enum(["HIGH", "MEDIUM", "LOW"]),
    detectionReason: z.string()
  }),
  holder: z.object({
    fullName: z.string().nullable(),
    dateOfBirth: z.string().nullable(),
    nationality: z.string().nullable(),
    passportNumber: z.string().nullable(),
    sirbNumber: z.string().nullable(),
    rank: z.string().nullable(),
    photo: z.enum(["PRESENT", "ABSENT"])
  }),
  fields: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      value: z.string(),
      importance: z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]),
      status: z.enum(["OK", "EXPIRED", "WARNING", "MISSING", "N/A"])
    })
  ),
  validity: z.object({
    dateOfIssue: z.string().nullable(),
    dateOfExpiry: z.string().nullable(),
    isExpired: z.boolean(),
    daysUntilExpiry: z.number().nullable(),
    revalidationRequired: z.boolean().nullable()
  }),
  compliance: z.object({
    issuingAuthority: z.string().nullable(),
    regulationReference: z.string().nullable(),
    imoModelCourse: z.string().nullable(),
    recognizedAuthority: z.boolean().nullable(),
    limitations: z.string().nullable()
  }),
  medicalData: z.object({
    fitnessResult: z.enum(["FIT", "UNFIT", "N/A"]),
    drugTestResult: z.enum(["NEGATIVE", "POSITIVE", "N/A"]),
    restrictions: z.string().nullable(),
    specialNotes: z.string().nullable(),
    expiryDate: z.string().nullable()
  }),
  flags: z.array(
    z.object({
      severity: z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]),
      message: z.string()
    })
  ),
  summary: z.string()
});

export const validationResultSchema = z.object({
  sessionId: z.string(),
  holderProfile: z.record(z.unknown()),
  consistencyChecks: z.array(z.record(z.unknown())),
  missingDocuments: z.array(z.record(z.unknown())),
  expiringDocuments: z.array(z.record(z.unknown())),
  medicalFlags: z.array(z.record(z.unknown())),
  overallStatus: z.enum(["APPROVED", "CONDITIONAL", "REJECTED"]),
  overallScore: z.number(),
  summary: z.string(),
  recommendations: z.array(z.string()),
  validatedAt: z.string()
});
