/**
 * Agent - 생성형 에이전트 오케스트레이터
 *
 * 기억 스트림, 성찰 엔진, 계획 시스템을 결합하여
 * 에이전트의 자율적 행동을 제어한다.
 */

import Anthropic from "@anthropic-ai/sdk";
import type {
  AgentState,
  AgentAction,
  Persona,
  Plan,
  MemoryRecord,
  WorldEvent,
} from "../types/index.js";
import { MemoryStream } from "./memory-stream.js";
import { ReflectionEngine } from "./reflection.js";
import { PlanningSystem } from "./planning.js";
import { config } from "../config.js";

const ACTION_PROMPT = `You are {name}, a {age}-year-old {occupation} living in a village.

About you: {description}

Your current situation:
- Location: {location}
- Current plan: {plan}
- Time: {time}
- Energy: {energy}%, Mood: {mood}

Relevant memories:
{memories}

Recent observations:
{observations}

What do you do next? Choose ONE action:
- move: Go to a different location
- speak: Say something to someone nearby
- interact: Interact with an object
- observe: Look around and notice things
- think: Reflect internally
- use_tool: Use an available tool

Respond in JSON:
{{"type": "move|speak|interact|observe|think|use_tool", "description": "what you do", "target": "who/where (optional)"}}`;

export class Agent {
  readonly id: string;
  readonly persona: Persona;
  private state: AgentState;
  private memoryStream: MemoryStream;
  private reflectionEngine: ReflectionEngine;
  private planningSystem: PlanningSystem;
  private llm: Anthropic;
  private currentAgenda: Plan[] = [];

  constructor(persona: Persona, memoryStream: MemoryStream) {
    this.id = persona.id;
    this.persona = persona;
    this.memoryStream = memoryStream;
    this.reflectionEngine = new ReflectionEngine(memoryStream);
    this.planningSystem = new PlanningSystem();
    this.llm = new Anthropic();

    this.state = {
      id: persona.id,
      persona,
      currentLocation: "home",
      currentAction: "sleeping",
      currentPlan: null,
      status: "idle",
      energy: 100,
      mood: 0.5,
      simulationTime: 0,
    };

    // 핵심 기억(인터뷰 데이터) 로드
    for (const coreMemory of persona.coreMemories) {
      this.memoryStream.add(
        this.id,
        "observation",
        coreMemory,
        9, // 핵심 기억은 높은 중요도
        0,
      );
    }
  }

  getState(): AgentState {
    return { ...this.state };
  }

  /**
   * 시뮬레이션 틱 - 에이전트의 한 스텝 실행
   */
  async tick(
    simulationTime: number,
    nearbyAgents: AgentState[],
    observations: string[],
  ): Promise<AgentAction> {
    this.state.simulationTime = simulationTime;

    // 1. 관찰 기록
    for (const obs of observations) {
      this.memoryStream.add(this.id, "observation", obs, 3, simulationTime);
    }

    // 2. 성찰 확인 및 실행
    if (this.reflectionEngine.shouldReflect(this.id, simulationTime)) {
      await this.reflectionEngine.reflect(
        this.id,
        this.persona,
        simulationTime,
      );
    }

    // 3. 현재 계획 확인 및 업데이트
    await this.updatePlan(simulationTime);

    // 4. 기억 검색 - 현재 상황에 관련된 기억 인출
    const contextQuery = this.buildContextQuery(nearbyAgents, observations);
    const relevantMemories = this.memoryStream.retrieve(
      {
        agentId: this.id,
        query: contextQuery,
        topK: config.memoryRetrievalTopK,
      },
      simulationTime,
    );

    // 5. 행동 결정
    const action = await this.decideAction(
      relevantMemories.map((r) => r.memory),
      observations,
      simulationTime,
    );

    // 6. 행동 기록
    this.memoryStream.add(
      this.id,
      "action",
      `${this.persona.name}이(가) ${action.description}`,
      this.rateImportance(action),
      simulationTime,
    );

    this.state.currentAction = action.description;
    if (action.type === "move" && action.target) {
      this.state.currentLocation = action.target;
    }

    return action;
  }

  /**
   * 다른 에이전트와 대화
   */
  async converse(
    otherAgent: Agent,
    simulationTime: number,
    topic?: string,
  ): Promise<string> {
    const memories = this.memoryStream.retrieve(
      {
        agentId: this.id,
        query: `${otherAgent.persona.name}와의 대화 ${topic ?? ""}`,
        topK: 5,
      },
      simulationTime,
    );

    const memoryContext = memories
      .map((m) => m.memory.content)
      .join("\n");

    const response = await this.llm.messages.create({
      model: config.modelId,
      max_tokens: 256,
      messages: [
        {
          role: "user",
          content: `You are ${this.persona.name}. You're talking to ${otherAgent.persona.name}.
Your memories about them: ${memoryContext || "No prior memories"}
Topic: ${topic ?? "casual conversation"}

What do you say? Respond naturally as this persona. Keep it brief (1-3 sentences).`,
        },
      ],
    });

    const dialogue =
      response.content[0].type === "text"
        ? response.content[0].text
        : "";

    // 대화 기록
    this.memoryStream.add(
      this.id,
      "dialogue",
      `${this.persona.name}이(가) ${otherAgent.persona.name}에게: "${dialogue}"`,
      5,
      simulationTime,
      { involvedAgents: [otherAgent.id] },
    );

    return dialogue;
  }

  /**
   * 외부 이벤트에 대한 반응적 재계획
   */
  async handleEvent(event: WorldEvent, simulationTime: number): Promise<void> {
    const result = await this.planningSystem.reactiveReplan(
      this.persona,
      this.state.currentPlan,
      event.description,
      simulationTime,
    );

    if (result.shouldReplan && result.newPlan) {
      if (this.state.currentPlan) {
        this.state.currentPlan.status = "cancelled";
      }
      this.state.currentPlan = result.newPlan;

      this.memoryStream.add(
        this.id,
        "observation",
        `계획을 변경함: ${result.newPlan.description} (이유: ${event.description})`,
        6,
        simulationTime,
      );
    }
  }

  private async updatePlan(simulationTime: number): Promise<void> {
    // 일일 계획이 없거나 모든 계획이 완료되었으면 새로 수립
    const activePlans = this.currentAgenda.filter(
      (p) => p.status === "pending" || p.status === "active",
    );

    if (activePlans.length === 0) {
      const reflections = this.memoryStream.getReflections(this.id, 5);
      const date = new Date(simulationTime * 60000).toISOString().split("T")[0];
      const agenda = await this.planningSystem.createDailyAgenda(
        this.persona,
        date,
        reflections,
        this.state,
      );
      this.currentAgenda = agenda.plans;
    }

    // 현재 시간에 맞는 계획 활성화
    const currentMinute = simulationTime;
    const nextPlan = this.currentAgenda.find(
      (p) =>
        p.status === "pending" &&
        p.startTime <= currentMinute &&
        p.endTime > currentMinute,
    );

    if (nextPlan) {
      if (this.state.currentPlan) {
        this.state.currentPlan.status = "completed";
      }
      nextPlan.status = "active";
      this.state.currentPlan = nextPlan;
    }
  }

  private async decideAction(
    memories: MemoryRecord[],
    observations: string[],
    simulationTime: number,
  ): Promise<AgentAction> {
    const timeHours = Math.floor(simulationTime / 60);
    const timeMinutes = simulationTime % 60;

    const prompt = ACTION_PROMPT.replace("{name}", this.persona.name)
      .replace("{age}", String(this.persona.age))
      .replace("{occupation}", this.persona.occupation)
      .replace("{description}", this.persona.description)
      .replace("{location}", this.state.currentLocation)
      .replace(
        "{plan}",
        this.state.currentPlan?.description ?? "특별한 계획 없음",
      )
      .replace("{time}", `${timeHours}:${String(timeMinutes).padStart(2, "0")}`)
      .replace("{energy}", String(this.state.energy))
      .replace("{mood}", this.state.mood > 0 ? "좋음" : "보통")
      .replace(
        "{memories}",
        memories.map((m) => `- ${m.content}`).join("\n") || "없음",
      )
      .replace(
        "{observations}",
        observations.join("\n") || "주변에 특별한 것이 없다.",
      );

    const response = await this.llm.messages.create({
      model: config.modelId,
      max_tokens: 256,
      messages: [{ role: "user", content: prompt }],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "";

    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error("No JSON found");
      return JSON.parse(jsonMatch[0]) as AgentAction;
    } catch {
      return { type: "observe", description: "주변을 둘러본다." };
    }
  }

  private buildContextQuery(
    nearbyAgents: AgentState[],
    observations: string[],
  ): string {
    const parts: string[] = [];
    if (this.state.currentPlan) {
      parts.push(this.state.currentPlan.description);
    }
    if (nearbyAgents.length > 0) {
      parts.push(
        `근처에 ${nearbyAgents.map((a) => a.persona.name).join(", ")}이(가) 있다`,
      );
    }
    parts.push(...observations);
    return parts.join(". ");
  }

  private rateImportance(action: AgentAction): number {
    const highImportanceTypes = ["speak", "use_tool"];
    return highImportanceTypes.includes(action.type) ? 6 : 3;
  }
}
