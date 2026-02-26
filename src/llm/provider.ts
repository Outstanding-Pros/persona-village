/**
 * LLM Provider - 추상화 인터페이스
 *
 * Anthropic API, Ollama (로컬), Mock (테스트) 전환 가능.
 * 설정: LLM_PROVIDER=anthropic|ollama|mock
 */

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ChatOptions {
  maxTokens?: number;
  temperature?: number;
}

export interface LLMProvider {
  chat(messages: ChatMessage[], options?: ChatOptions): Promise<string>;
}
