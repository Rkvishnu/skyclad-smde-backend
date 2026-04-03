import { ExtractionPayload, ValidationResult } from "../types";

export interface VisionDocumentInput {
  mimeType: string;
  fileName: string;
  base64Data: string;
}

export interface LlmProvider {
  extractDocument(input: {
    prompt: string;
    document: VisionDocumentInput;
    timeoutMs: number;
  }): Promise<string>;
  repairJson(input: {
    rawResponse: string;
    timeoutMs: number;
  }): Promise<string>;
  validateSession(input: {
    prompt: string;
    sessionId: string;
    timeoutMs: number;
  }): Promise<string>;
}

export interface MockBehaviors {
  extract?: (input: VisionDocumentInput) => string | Promise<string>;
  repair?: (raw: string) => string | Promise<string>;
  validate?: (sessionId: string) => string | Promise<string>;
}
