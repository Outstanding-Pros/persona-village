/**
 * Reflection Engine - 성찰 엔진
 *
 * 에피소드 기억을 추상적 통찰로 변환한다.
 * 기억 중요도 합계가 임계값을 넘으면 성찰을 트리거한다.
 *
 * "이 에이전트의 장기적 목표는 무엇인가?"
 * "이 인물이 주변 사람들에 대해 느끼는 공통된 태도는 무엇인가?"
 */

import Anthropic from "@anthropic-ai/sdk";
import type { MemoryRecord, Reflection, Persona } from "../types/index.js";
import type { MemoryStream } from "./memory-stream.js";
import { config } from "../config.js";

const REFLECTION_PROMPT = `You are analyzing the memories of a persona in a village simulation.

Persona: {persona_description}

Recent memories:
{memories}

Based on these memories, generate {count} high-level reflections about this persona.
Each reflection should be an abstract insight about their personality, relationships, goals, or behavioral patterns.

Respond in JSON format:
[
  {{"insight": "...", "source_memory_ids": ["id1", "id2", ...]}}
]`;

export class ReflectionEngine {
  private llm: Anthropic;
  private memoryStream: MemoryStream;
  private importanceThreshold: number;
  private lastReflectionTime: Map<string, number> = new Map();

  constructor(memoryStream: MemoryStream) {
    this.llm = new Anthropic();
    this.memoryStream = memoryStream;
    this.importanceThreshold = config.reflectionImportanceThreshold;
  }

  /**
   * 성찰이 필요한지 확인
   */
  shouldReflect(agentId: string, currentTime: number): boolean {
    const lastTime = this.lastReflectionTime.get(agentId) ?? 0;
    const importanceSum = this.memoryStream.getRecentImportanceSum(
      agentId,
      lastTime,
    );
    return importanceSum >= this.importanceThreshold;
  }

  /**
   * 성찰 수행 - LLM을 사용하여 최근 기억에서 통찰 추출
   */
  async reflect(
    agentId: string,
    persona: Persona,
    currentTime: number,
    reflectionCount = 3,
  ): Promise<Reflection[]> {
    const recentMemories = this.memoryStream.getRecent(agentId, 50);
    if (recentMemories.length === 0) return [];

    const memoriesText = recentMemories
      .map((m) => `[${m.id}] (importance: ${m.importance}) ${m.content}`)
      .join("\n");

    const prompt = REFLECTION_PROMPT.replace(
      "{persona_description}",
      `${persona.name}, ${persona.age}세, ${persona.occupation}. ${persona.description}`,
    )
      .replace("{memories}", memoriesText)
      .replace("{count}", String(reflectionCount));

    const response = await this.llm.messages.create({
      model: config.modelId,
      max_tokens: 1024,
      messages: [{ role: "user", content: prompt }],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "";

    const reflections = this.parseReflections(text, agentId, currentTime);

    // 성찰 결과를 기억 스트림에 저장
    for (const reflection of reflections) {
      this.memoryStream.add(
        agentId,
        "reflection",
        reflection.insight,
        8, // 성찰은 높은 중요도
        currentTime,
        {
          sourceMemoryIds: reflection.sourceMemoryIds,
        },
      );
    }

    this.lastReflectionTime.set(agentId, currentTime);
    return reflections;
  }

  /**
   * 성찰 질문 생성 - 에이전트에 대한 핵심 질문을 도출
   */
  async generateReflectionQuestions(
    agentId: string,
    recentMemories: MemoryRecord[],
  ): Promise<string[]> {
    const memoriesText = recentMemories
      .map((m) => m.content)
      .join("\n");

    const response = await this.llm.messages.create({
      model: config.modelId,
      max_tokens: 512,
      messages: [
        {
          role: "user",
          content: `Given these recent experiences of a village resident:\n${memoriesText}\n\nGenerate 3 questions that would help understand this person's deeper motivations and patterns. Respond as a JSON array of strings.`,
        },
      ],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "[]";

    try {
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      return jsonMatch ? JSON.parse(jsonMatch[0]) : [];
    } catch {
      return [];
    }
  }

  private parseReflections(
    text: string,
    agentId: string,
    currentTime: number,
  ): Reflection[] {
    try {
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) return [];

      const parsed = JSON.parse(jsonMatch[0]) as Array<{
        insight: string;
        source_memory_ids?: string[];
      }>;

      return parsed.map((item, idx) => ({
        id: `reflection-${agentId}-${currentTime}-${idx}`,
        agentId,
        insight: item.insight,
        sourceMemoryIds: item.source_memory_ids ?? [],
        depth: 1,
        createdAt: currentTime,
      }));
    } catch {
      return [];
    }
  }
}
