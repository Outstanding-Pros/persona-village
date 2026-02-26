/**
 * Simulation Engine - 시뮬레이션 엔진
 *
 * 메인 시뮬레이션 루프. 매 틱마다:
 * 1. 시간 전진
 * 2. 모든 활성 에이전트의 관찰 생성
 * 3. 에이전트 행동 결정 (병렬)
 * 4. 행동 결과 반영
 * 5. 월드 이벤트 처리
 * 6. (옵션) 웹 클라이언트에 상태 브로드캐스트
 */

import { Agent } from "../agent/agent.js";
import { MemoryStream } from "../agent/memory-stream.js";
import { World } from "./world.js";
import type {
  Persona,
  AgentAction,
  AgentState,
  SimulationTime,
} from "../types/index.js";
import { config } from "../config.js";

export interface SimulationCallbacks {
  onTick?: (time: SimulationTime, agents: AgentState[]) => void;
  onAgentAction?: (agentId: string, action: AgentAction) => void;
  onEvent?: (event: string) => void;
}

export class SimulationEngine {
  private world: World;
  private agents: Map<string, Agent> = new Map();
  private memoryStream: MemoryStream;
  private running = false;
  private callbacks: SimulationCallbacks;
  private tickCount = 0;

  constructor(callbacks: SimulationCallbacks = {}) {
    this.world = new World();
    this.memoryStream = new MemoryStream();
    this.callbacks = callbacks;
  }

  /**
   * 시뮬레이션 초기화
   */
  initialize(): void {
    this.world.initializeDefaultMap();
    console.log("World initialized with default map");
  }

  /**
   * 에이전트를 마을에 추가
   */
  addAgent(persona: Persona, initialLocation = "home"): Agent {
    if (this.agents.size >= config.maxAgents) {
      throw new Error(`Maximum agent limit (${config.maxAgents}) reached`);
    }

    const agent = new Agent(persona, this.memoryStream);
    this.agents.set(persona.id, agent);

    agent.setLocation(initialLocation);
    this.world.registerAgent(agent.getState());

    console.log(`Agent added: ${persona.name} at ${initialLocation}`);
    return agent;
  }

  /**
   * 시뮬레이션 시작
   */
  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    console.log(
      `Simulation started. ${this.agents.size} agents, tick interval: ${config.tickIntervalMs}ms`,
    );

    while (this.running) {
      await this.executeTick();
      await sleep(config.tickIntervalMs);
    }
  }

  /**
   * 시뮬레이션 정지
   */
  stop(): void {
    this.running = false;
    console.log(`Simulation stopped after ${this.tickCount} ticks`);
  }

  /**
   * 단일 틱 실행 (수동 제어용)
   */
  async executeTick(): Promise<void> {
    this.tickCount++;

    // 1. 시간 전진
    const time = this.world.advanceTick();

    // 2. 활성 에이전트 목록
    const activeAgents = Array.from(this.agents.values()).filter(
      (a) => a.getState().status !== "sleeping",
    );

    // 3. 각 에이전트 틱 실행 (동시 처리)
    const actionPromises = activeAgents.map(async (agent) => {
      const state = agent.getState();

      // 주변 관찰 생성
      const observations = this.world.getObservationsFor(
        agent.id,
        state.currentLocation,
      );

      // 같은 장소의 다른 에이전트
      const nearbyAgentIds = this.world
        .getAgentsAtLocation(state.currentLocation)
        .filter((id) => id !== agent.id);
      const nearbyAgents = nearbyAgentIds
        .map((id) => this.agents.get(id)?.getState())
        .filter((s): s is AgentState => s !== undefined);

      // 에이전트 행동 결정
      const action = await agent.tick(
        time.tick,
        nearbyAgents,
        observations,
      );

      return { agentId: agent.id, action };
    });

    const results = await Promise.allSettled(actionPromises);

    // 4. 행동 결과 반영
    for (const result of results) {
      if (result.status === "fulfilled") {
        const { agentId, action } = result.value;
        this.applyAction(agentId, action);
        this.callbacks.onAgentAction?.(agentId, action);
      } else {
        const reason = result.reason instanceof Error
          ? result.reason.message
          : String(result.reason);
        console.error(`  ✗ Agent tick failed: ${reason}`);
      }
    }

    // 5. 콜백
    const allStates = Array.from(this.agents.values()).map((a) =>
      a.getState(),
    );
    this.callbacks.onTick?.(time, allStates);
  }

  /**
   * 에이전트 행동을 월드에 반영
   */
  private applyAction(agentId: string, action: AgentAction): void {
    const agent = this.agents.get(agentId);
    if (!agent) return;

    switch (action.type) {
      case "move":
        if (action.target) {
          const state = agent.getState();
          this.world.moveAgent(agentId, state.currentLocation, action.target);
        }
        break;

      case "speak":
        if (action.target) {
          const targetAgent = this.agents.get(action.target);
          if (targetAgent) {
            // 대화 상대에게도 관찰로 기록
            this.memoryStream.add(
              action.target,
              "dialogue",
              `${agent.persona.name}이(가) 나에게 말했다: "${action.description}"`,
              5,
              this.world.getTime().tick,
              { involvedAgents: [agentId] },
            );
          }
        }
        break;

      case "use_tool":
        // MCP 도구 호출 처리
        this.callbacks.onEvent?.(
          `Agent ${agent.persona.name} used tool: ${action.toolName}`,
        );
        break;
    }
  }

  getWorld(): World {
    return this.world;
  }

  getAgent(id: string): Agent | undefined {
    return this.agents.get(id);
  }

  getAllAgents(): Agent[] {
    return Array.from(this.agents.values());
  }

  getTickCount(): number {
    return this.tickCount;
  }

  /**
   * 시뮬레이션 상태 스냅샷 (웹 시각화용)
   */
  getSnapshot(): Record<string, unknown> {
    // 라이브 에이전트 상태 (엔진의 실제 데이터 사용)
    const agents: Record<string, unknown> = {};
    for (const agent of this.agents.values()) {
      const state = agent.getState();
      agents[agent.id] = {
        id: agent.id,
        name: agent.persona.name,
        occupation: agent.persona.occupation,
        location: state.currentLocation,
        action: state.currentAction,
        status: state.status,
        energy: state.energy,
        mood: state.mood,
      };
    }

    return {
      tick: this.tickCount,
      time: this.world.getTime(),
      running: this.running,
      agents,
      agentCount: this.agents.size,
    };
  }

  cleanup(): void {
    this.stop();
    this.memoryStream.close();
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
