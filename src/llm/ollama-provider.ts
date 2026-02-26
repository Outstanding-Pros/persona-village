/**
 * Ollama Provider - 로컬 LLM 추론
 *
 * Ollama API: http://localhost:11434/api/chat
 * 설치: https://ollama.com
 * 모델: ollama pull llama3.2 (또는 qwen2.5, mistral 등)
 */

import type { LLMProvider, ChatMessage, ChatOptions } from "./provider.js";
import { config } from "../config.js";

export class OllamaProvider implements LLMProvider {
  private baseUrl: string;
  private model: string;

  constructor(
    baseUrl = "http://localhost:11434",
    model?: string,
  ) {
    this.baseUrl = baseUrl;
    this.model = model ?? config.ollamaModel;
  }

  async chat(messages: ChatMessage[], options?: ChatOptions): Promise<string> {
    const response = await fetch(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        stream: false,
        options: {
          num_predict: options?.maxTokens ?? 1024,
          temperature: options?.temperature ?? 0.7,
        },
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Ollama error (${response.status}): ${text}`);
    }

    const data = (await response.json()) as { message: { content: string } };
    return data.message.content;
  }
}
