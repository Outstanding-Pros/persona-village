import Anthropic from "@anthropic-ai/sdk";
import type { LLMProvider, ChatMessage, ChatOptions } from "./provider.js";
import { config } from "../config.js";

export class AnthropicProvider implements LLMProvider {
  private client: Anthropic;

  constructor() {
    this.client = new Anthropic();
  }

  async chat(messages: ChatMessage[], options?: ChatOptions): Promise<string> {
    const response = await this.client.messages.create({
      model: config.modelId,
      max_tokens: options?.maxTokens ?? 1024,
      messages: messages.map((m) => ({
        role: m.role === "system" ? "user" : m.role,
        content: m.content,
      })),
    });

    return response.content[0].type === "text" ? response.content[0].text : "";
  }
}
