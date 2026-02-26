/**
 * LLM Provider Factory
 *
 * LLM_PROVIDER 환경변수로 프로바이더 전환:
 * - "anthropic": Claude API (유료)
 * - "ollama": 로컬 Ollama (무료, 설치 필요)
 * - "mock": 룰 기반 테스트 (무료, 설치 불필요)
 */

export type { LLMProvider, ChatMessage, ChatOptions } from "./provider.js";

import type { LLMProvider } from "./provider.js";
import { AnthropicProvider } from "./anthropic-provider.js";
import { OllamaProvider } from "./ollama-provider.js";
import { MockProvider } from "./mock-provider.js";
import { config } from "../config.js";

let _instance: LLMProvider | null = null;

export function getLLM(): LLMProvider {
  if (!_instance) {
    _instance = createProvider(config.llmProvider);
    console.log(`LLM Provider: ${config.llmProvider}`);
  }
  return _instance;
}

function createProvider(provider: string): LLMProvider {
  switch (provider) {
    case "anthropic":
      return new AnthropicProvider();
    case "ollama":
      return new OllamaProvider();
    case "mock":
      return new MockProvider();
    default:
      throw new Error(
        `Unknown LLM provider: ${provider}. Use "anthropic", "ollama", or "mock".`,
      );
  }
}
