export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details: Record<string, unknown> = {}
  ) {
    super(message);
  }
}

export function toErrorPayload(error: unknown): {
  statusCode: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
} {
  if (error instanceof AppError) {
    const headers: Record<string, string> = {};

    if (typeof error.details.retryAfterMs === "number") {
      headers["Retry-After"] = Math.ceil(Number(error.details.retryAfterMs) / 1000).toString();
    }

    return {
      statusCode: error.statusCode,
      headers,
      body: {
        error: error.code,
        message: error.message,
        extractionId: error.details.extractionId ?? null,
        retryAfterMs: error.details.retryAfterMs ?? null
      }
    };
  }

  return {
    statusCode: 500,
    body: {
      error: "INTERNAL_ERROR",
      message: "Unexpected server error",
      extractionId: null,
      retryAfterMs: null
    }
  };
}
