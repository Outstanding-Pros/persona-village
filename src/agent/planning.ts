/**
 * Planning System - 계층적 계획 수립 및 반응적 행동 제어
 *
 * 1. 일일 계획(Agenda) 수립: 페르소나 + 성찰 기억 기반
 * 2. 재귀적 세분화: 일 → 시간 → 분 단위
 * 3. 반응적 재계획(Reactive Re-planning): 실시간 이벤트에 따른 수정
 */

import Anthropic from "@anthropic-ai/sdk";
import { v4 as uuid } from "uuid";
import type {
  Plan,
  DailyAgenda,
  Persona,
  AgentState,
  MemoryRecord,
} from "../types/index.js";
import { config } from "../config.js";

const DAILY_PLAN_PROMPT = `You are generating a daily plan for a persona in a village simulation.

Persona: {persona}
Current date: {date}
Recent reflections: {reflections}
Current state: {state}

Generate a realistic daily schedule for this person. Include activities like waking up, meals, work, social interactions, hobbies, and rest.

Respond in JSON format:
[
  {{"description": "activity description", "start_hour": 7, "end_hour": 8, "location": "location name"}}
]

Generate 8-12 activities covering the full day (6am to 11pm).`;

const REPLAN_PROMPT = `A persona in a village simulation needs to adjust their plan.

Persona: {persona}
Current plan: {current_plan}
New event: {event}
Current time: {time}

Should this person change their current plan? If yes, what should they do instead?

Respond in JSON:
{{"should_replan": true/false, "new_plan": {{"description": "...", "duration_minutes": N, "location": "..."}} }}`;

export class PlanningSystem {
  private llm: Anthropic;

  constructor() {
    this.llm = new Anthropic();
  }

  /**
   * 일일 계획 수립
   */
  async createDailyAgenda(
    persona: Persona,
    date: string,
    reflections: MemoryRecord[],
    currentState: AgentState,
  ): Promise<DailyAgenda> {
    const reflectionText = reflections
      .slice(0, 5)
      .map((r) => r.content)
      .join("\n");

    const prompt = DAILY_PLAN_PROMPT.replace(
      "{persona}",
      `${persona.name}, ${persona.age}세, ${persona.occupation}. ${persona.description}`,
    )
      .replace("{date}", date)
      .replace("{reflections}", reflectionText || "없음")
      .replace(
        "{state}",
        `위치: ${currentState.currentLocation}, 기분: ${currentState.mood > 0 ? "좋음" : "보통"}, 에너지: ${currentState.energy}%`,
      );

    const response = await this.llm.messages.create({
      model: config.modelId,
      max_tokens: 1024,
      messages: [{ role: "user", content: prompt }],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "[]";

    const activities = this.parseDailyPlan(text);

    const plans: Plan[] = activities.map((activity) => ({
      id: uuid(),
      agentId: persona.id,
      description: activity.description,
      startTime: activity.start_hour * 60, // minutes from midnight
      endTime: activity.end_hour * 60,
      location: activity.location,
      status: "pending" as const,
      subPlans: [],
      createdAt: Date.now(),
    }));

    return {
      agentId: persona.id,
      date,
      plans,
    };
  }

  /**
   * 반응적 재계획 - 예상치 못한 이벤트 발생 시
   */
  async reactiveReplan(
    persona: Persona,
    currentPlan: Plan | null,
    event: string,
    currentTime: number,
  ): Promise<{ shouldReplan: boolean; newPlan?: Plan }> {
    const prompt = REPLAN_PROMPT.replace(
      "{persona}",
      `${persona.name}, ${persona.occupation}`,
    )
      .replace(
        "{current_plan}",
        currentPlan?.description ?? "특별한 계획 없음",
      )
      .replace("{event}", event)
      .replace("{time}", `${Math.floor(currentTime / 60)}:${String(currentTime % 60).padStart(2, "0")}`);

    const response = await this.llm.messages.create({
      model: config.modelId,
      max_tokens: 512,
      messages: [{ role: "user", content: prompt }],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "";

    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return { shouldReplan: false };

      const result = JSON.parse(jsonMatch[0]) as {
        should_replan: boolean;
        new_plan?: { description: string; duration_minutes: number; location: string };
      };

      if (!result.should_replan || !result.new_plan) {
        return { shouldReplan: false };
      }

      return {
        shouldReplan: true,
        newPlan: {
          id: uuid(),
          agentId: persona.id,
          description: result.new_plan.description,
          startTime: currentTime,
          endTime: currentTime + result.new_plan.duration_minutes,
          location: result.new_plan.location,
          status: "pending",
          subPlans: [],
          createdAt: Date.now(),
        },
      };
    } catch {
      return { shouldReplan: false };
    }
  }

  /**
   * 계획을 더 세밀한 단위로 세분화
   */
  async decomposePlan(
    plan: Plan,
    persona: Persona,
  ): Promise<Plan[]> {
    const durationMinutes = plan.endTime - plan.startTime;
    if (durationMinutes <= 15) return [plan];

    const response = await this.llm.messages.create({
      model: config.modelId,
      max_tokens: 512,
      messages: [
        {
          role: "user",
          content: `Break down this activity into smaller 10-15 minute steps for ${persona.name} (${persona.occupation}):
Activity: ${plan.description} (${durationMinutes} minutes at ${plan.location})

Respond as JSON array: [{"description": "...", "duration_minutes": N}]`,
        },
      ],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "[]";

    try {
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) return [plan];

      const steps = JSON.parse(jsonMatch[0]) as Array<{
        description: string;
        duration_minutes: number;
      }>;

      let currentStart = plan.startTime;
      return steps.map((step) => {
        const subPlan: Plan = {
          id: uuid(),
          agentId: plan.agentId,
          description: step.description,
          startTime: currentStart,
          endTime: currentStart + step.duration_minutes,
          location: plan.location,
          status: "pending",
          subPlans: [],
          createdAt: Date.now(),
        };
        currentStart += step.duration_minutes;
        return subPlan;
      });
    } catch {
      return [plan];
    }
  }

  private parseDailyPlan(
    text: string,
  ): Array<{ description: string; start_hour: number; end_hour: number; location: string }> {
    try {
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) return [];
      return JSON.parse(jsonMatch[0]);
    } catch {
      return [];
    }
  }
}
