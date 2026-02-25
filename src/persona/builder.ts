/**
 * Persona Builder - 페르소나 생성기
 *
 * 인터뷰 데이터 또는 템플릿으로부터 에이전트 페르소나를 생성한다.
 * "데이터 기반 페르소나 구축" - 실제 인물의 인터뷰 데이터를
 * 에이전트의 핵심 기억으로 변환하는 프로세스.
 */

import Anthropic from "@anthropic-ai/sdk";
import { v4 as uuid } from "uuid";
import type { Persona, Relationship, EconomicStatus } from "../types/index.js";
import { config } from "../config.js";

const PERSONA_FROM_INTERVIEW_PROMPT = `You are converting interview data into a structured persona for a village simulation.

Interview transcript:
{interview}

Extract the following information and respond in JSON:
{{
  "name": "person's name or a realistic pseudonym",
  "age": number,
  "traits": ["trait1", "trait2", ...],
  "occupation": "their job",
  "description": "2-3 sentence identity description",
  "core_memories": ["key life experience 1", "key life experience 2", ...],
  "values": ["value1", "value2", ...],
  "economic_status": {{
    "income": estimated_number,
    "savings": estimated_number,
    "occupation": "job title",
    "employment_status": "employed|unemployed|self-employed|retired"
  }}
}}

Extract 5-10 core memories that define this person's personality and worldview.
Focus on experiences that would influence their daily decisions and social behavior.`;

export class PersonaBuilder {
  private llm: Anthropic;

  constructor() {
    this.llm = new Anthropic();
  }

  /**
   * 인터뷰 텍스트로부터 페르소나 생성
   */
  async fromInterview(interviewText: string): Promise<Persona> {
    const prompt = PERSONA_FROM_INTERVIEW_PROMPT.replace(
      "{interview}",
      interviewText,
    );

    const response = await this.llm.messages.create({
      model: config.modelId,
      max_tokens: 1024,
      messages: [{ role: "user", content: prompt }],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "";

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("Failed to parse persona from interview data");
    }

    const data = JSON.parse(jsonMatch[0]);
    return this.buildPersona(data);
  }

  /**
   * 수동 데이터로부터 페르소나 생성
   */
  fromTemplate(template: PersonaTemplate): Persona {
    return {
      id: uuid(),
      name: template.name,
      age: template.age,
      traits: template.traits,
      occupation: template.occupation,
      description: template.description,
      coreMemories: template.coreMemories ?? [],
      values: template.values ?? [],
      relationships: [],
      economicStatus: template.economicStatus ?? {
        income: 30000,
        savings: 10000,
        occupation: template.occupation,
        employmentStatus: "employed",
      },
    };
  }

  /**
   * 두 페르소나 간의 관계 설정
   */
  setRelationship(
    persona: Persona,
    targetPersona: Persona,
    type: Relationship["type"],
    sentiment: number,
    description: string,
  ): void {
    const existingIdx = persona.relationships.findIndex(
      (r) => r.targetAgentId === targetPersona.id,
    );

    const relationship: Relationship = {
      targetAgentId: targetPersona.id,
      type,
      sentiment: Math.max(-1, Math.min(1, sentiment)),
      description,
    };

    if (existingIdx >= 0) {
      persona.relationships[existingIdx] = relationship;
    } else {
      persona.relationships.push(relationship);
    }
  }

  private buildPersona(data: Record<string, unknown>): Persona {
    return {
      id: uuid(),
      name: data.name as string,
      age: data.age as number,
      traits: (data.traits as string[]) ?? [],
      occupation: data.occupation as string,
      description: data.description as string,
      coreMemories: (data.core_memories as string[]) ?? [],
      values: (data.values as string[]) ?? [],
      relationships: [],
      economicStatus: (data.economic_status as EconomicStatus) ?? {
        income: 30000,
        savings: 10000,
        occupation: data.occupation as string,
        employmentStatus: "employed" as const,
      },
    };
  }
}

export interface PersonaTemplate {
  name: string;
  age: number;
  traits: string[];
  occupation: string;
  description: string;
  coreMemories?: string[];
  values?: string[];
  economicStatus?: EconomicStatus;
}
