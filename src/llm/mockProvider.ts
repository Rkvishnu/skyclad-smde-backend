import { LlmProvider, MockBehaviors } from "./provider";

const defaultExtraction = JSON.stringify({
  detection: {
    documentType: "OTHER",
    documentName: "Unknown Document",
    category: "OTHER",
    applicableRole: "N/A",
    isRequired: false,
    confidence: "MEDIUM",
    detectionReason: "Fallback mock output."
  },
  holder: {
    fullName: null,
    dateOfBirth: null,
    nationality: null,
    passportNumber: null,
    sirbNumber: null,
    rank: null,
    photo: "ABSENT"
  },
  fields: [],
  validity: {
    dateOfIssue: null,
    dateOfExpiry: null,
    isExpired: false,
    daysUntilExpiry: null,
    revalidationRequired: null
  },
  compliance: {
    issuingAuthority: null,
    regulationReference: null,
    imoModelCourse: null,
    recognizedAuthority: null,
    limitations: null
  },
  medicalData: {
    fitnessResult: "N/A",
    drugTestResult: "N/A",
    restrictions: null,
    specialNotes: null,
    expiryDate: null
  },
  flags: [],
  summary: "Mock extraction response."
});

const defaultValidation = JSON.stringify({
  sessionId: "mock-session",
  holderProfile: {},
  consistencyChecks: [],
  missingDocuments: [],
  expiringDocuments: [],
  medicalFlags: [],
  overallStatus: "APPROVED",
  overallScore: 90,
  summary: "Mock validation response.",
  recommendations: [],
  validatedAt: new Date().toISOString()
});

export class MockLlmProvider implements LlmProvider {
  constructor(private readonly behaviors: MockBehaviors = {}) {}

  async extractDocument(input: {
    document: { mimeType: string; fileName: string; base64Data: string };
  }): Promise<string> {
    if (this.behaviors.extract) {
      return this.behaviors.extract(input.document);
    }

    return defaultExtraction;
  }

  async repairJson(input: { rawResponse: string }): Promise<string> {
    if (this.behaviors.repair) {
      return this.behaviors.repair(input.rawResponse);
    }

    return input.rawResponse;
  }

  async validateSession(input: { sessionId: string }): Promise<string> {
    if (this.behaviors.validate) {
      return this.behaviors.validate(input.sessionId);
    }

    return defaultValidation;
  }
}
