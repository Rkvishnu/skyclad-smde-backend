export const successfulExtractionResponse = JSON.stringify({
  detection: {
    documentType: "PEME",
    documentName: "Pre-Employment Medical Examination",
    category: "MEDICAL",
    applicableRole: "ENGINE",
    isRequired: true,
    confidence: "HIGH",
    detectionReason: "The certificate title and medical findings identify it as a PEME."
  },
  holder: {
    fullName: "Samuel P. Samoya",
    dateOfBirth: "12/03/1988",
    nationality: "Filipino",
    passportNumber: null,
    sirbNumber: "C0869326",
    rank: "Third Engineer",
    photo: "PRESENT"
  },
  fields: [
    {
      key: "fitness_result",
      label: "Fitness Result",
      value: "FIT",
      importance: "CRITICAL",
      status: "OK"
    }
  ],
  validity: {
    dateOfIssue: "06/01/2025",
    dateOfExpiry: "06/01/2027",
    isExpired: false,
    daysUntilExpiry: 660,
    revalidationRequired: false
  },
  compliance: {
    issuingAuthority: "Sky Medical Clinic",
    regulationReference: null,
    imoModelCourse: null,
    recognizedAuthority: true,
    limitations: null
  },
  medicalData: {
    fitnessResult: "FIT",
    drugTestResult: "NEGATIVE",
    restrictions: null,
    specialNotes: "Cleared by specialists.",
    expiryDate: "06/01/2027"
  },
  flags: [],
  summary: "Medical exam confirms the holder is fit for duty. No immediate compliance risks were identified."
});

export const validationResponse = JSON.stringify({
  sessionId: "session-1",
  holderProfile: {
    fullName: "Samuel P. Samoya",
    applicableRole: "ENGINE"
  },
  consistencyChecks: [
    {
      field: "fullName",
      status: "MATCH",
      details: "Name matches across both documents."
    }
  ],
  missingDocuments: [],
  expiringDocuments: [],
  medicalFlags: [],
  overallStatus: "APPROVED",
  overallScore: 88,
  summary: "Available documents are internally consistent and acceptable for hiring review.",
  recommendations: ["Obtain the remaining role-specific certificates before deployment."],
  validatedAt: "2026-03-17T08:45:00Z"
});
