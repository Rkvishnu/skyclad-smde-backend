import { AppError } from "../errors";
import { LlmProvider, VisionDocumentInput } from "./provider";

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeoutId: NodeJS.Timeout | null = null;

  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new AppError(500, "INTERNAL_ERROR", "LLM request timed out"));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

export class OpenAiCompatibleProvider implements LlmProvider {
  constructor(
    private readonly config: { apiKey: string; model: string; baseUrl?: string; provider: string }
  ) {}

  private async callModel(input: {
    prompt: string;
    timeoutMs: number;
    document?: VisionDocumentInput;
  }): Promise<string> {
    const endpoint = `${this.config.baseUrl ?? "https://api.openai.com/v1"}/chat/completions`;
    const content: Array<Record<string, unknown>> = [{ type: "text", text: input.prompt }];

    if (input.document) {
      content.unshift({
        type: "image_url",
        image_url: {
          url: `data:${input.document.mimeType};base64,${input.document.base64Data}`
        }
      });
    }

    const request = fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: [{ role: "user", content }],
        temperature: 0.1
      })
    }).then(async (response) => {
      if (!response.ok) {
        throw new Error(`${this.config.provider} request failed with ${response.status}`);
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
      };
      const content = payload.choices?.[0]?.message?.content;

      if (typeof content === "string") {
        return content;
      }

      if (Array.isArray(content)) {
        return content.map((item) => item.text ?? "").join("");
      }

      throw new Error("LLM response missing content");
    });

    return withTimeout(request, input.timeoutMs);
  }

  extractDocument(input: {
    prompt: string;
    document: VisionDocumentInput;
    timeoutMs: number;
  }): Promise<string> {
    return this.callModel(input);
  }

  repairJson(input: { rawResponse: string; timeoutMs: number }): Promise<string> {
    return this.callModel({
      prompt: `Clean the following into a single valid JSON object. Do not add commentary.\n\n${input.rawResponse}`,
      timeoutMs: input.timeoutMs
    });
  }

  validateSession(input: { prompt: string; sessionId: string; timeoutMs: number }): Promise<string> {
    return this.callModel({
      prompt: input.prompt,
      timeoutMs: input.timeoutMs
    });
  }
}
