import { AppConfig } from "../types";
import { MockLlmProvider } from "./mockProvider";
import { OpenAiCompatibleProvider } from "./openaiCompatibleProvider";
import { LlmProvider } from "./provider";

export function createLlmProvider(config: AppConfig): LlmProvider {
  if (config.llmProvider === "mock") {
    return new MockLlmProvider();
  }

  return new OpenAiCompatibleProvider({
    apiKey: config.llmApiKey,
    model: config.llmModel,
    baseUrl: config.llmBaseUrl,
    provider: config.llmProvider
  });
}
