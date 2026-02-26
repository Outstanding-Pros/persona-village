/**
 * Persona Village - 메인 엔트리 포인트
 *
 * 시뮬레이션을 초기화하고 실행한다.
 * 기본 페르소나를 로드하고, MCP 서버를 시작하며,
 * 옵션으로 웹 시각화를 활성화한다.
 */

import { SimulationEngine } from "./simulation/engine.js";
import { PersonaBuilder } from "./persona/builder.js";
import { defaultPersonas } from "./persona/templates/default-personas.js";
import { createResearchClient } from "./mcp/client.js";
import { VillageWebServer } from "./web/server.js";
import { MemoryStream } from "./agent/memory-stream.js";
import { webConfig } from "./config.js";
import type { AgentAction, AgentState, SimulationTime } from "./types/index.js";

async function main(): Promise<void> {
  console.log("═══════════════════════════════════════════");
  console.log("  페르소나 마을 (Persona Village) v0.1.0");
  console.log("═══════════════════════════════════════════\n");

  let webServer: VillageWebServer | null = null;

  // 1. 시뮬레이션 엔진 생성
  const engine = new SimulationEngine({
    onTick: (time: SimulationTime, agents: AgentState[]) => {
      const dateStr = time.currentDateTime.toLocaleString("ko-KR");
      const activeCount = agents.filter((a) => a.status !== "sleeping").length;
      console.log(
        `[Tick ${time.tick}] ${dateStr} | Active agents: ${activeCount}/${agents.length}`,
      );

      // 웹 클라이언트에 상태 브로드캐스트
      if (webServer) {
        webServer.broadcast(engine.getSnapshot());
      }
    },
    onAgentAction: (agentId: string, action: AgentAction) => {
      const agent = engine.getAgent(agentId);
      const name = agent?.persona.name ?? agentId;
      console.log(`  → ${name} | ${action.type}: ${action.description}`);
    },
    onEvent: (event: string) => {
      console.log(`  ★ Event: ${event}`);
    },
  });

  // 2. 월드 초기화
  engine.initialize();
  console.log("✓ World initialized\n");

  // 3. 기본 페르소나 로드
  const builder = new PersonaBuilder();
  const locations = ["cafe", "residential", "house_1", "park", "house_2"];

  for (let i = 0; i < defaultPersonas.length; i++) {
    const persona = builder.fromTemplate(defaultPersonas[i]);
    const location = locations[i % locations.length];
    engine.addAgent(persona, location);
  }
  console.log(`✓ ${defaultPersonas.length} agents loaded\n`);

  // 4. 외부 리서치 에이전트 연결
  try {
    const researchClient = await createResearchClient();
    if (!researchClient.isConnected()) {
      console.log("○ Research agent not connected\n");
    }
  } catch {
    console.log("○ Research agent connection skipped\n");
  }

  // 5. 웹 시각화
  if (webConfig.enabled) {
    webServer = new VillageWebServer();
    await webServer.start({
      onSelectAgent: (ws, agentId) => {
        const agent = engine.getAgent(agentId);
        if (!agent) return;

        // 기억 조회
        const stream = new MemoryStream();
        const memories = stream.getRecent(agentId, 10);
        stream.close();

        webServer!.sendAgentDetail(ws, {
          agentId,
          name: agent.persona.name,
          age: agent.persona.age,
          occupation: agent.persona.occupation,
          description: agent.persona.description,
          traits: agent.persona.traits,
          location: agent.getState().currentLocation,
          recentMemories: memories.map((m) => ({
            type: m.type,
            content: m.content,
            importance: m.importance,
          })),
        });
      },
    });
    console.log("");
  }

  // 6. 시뮬레이션 시작
  console.log("Starting simulation...\n");

  // Graceful shutdown
  process.on("SIGINT", () => {
    console.log("\n\nShutting down...");
    webServer?.stop();
    engine.cleanup();
    process.exit(0);
  });

  if (webConfig.enabled) {
    // 웹 모드: 연속 실행 (브라우저에서 실시간 관찰)
    engine.start();
  } else {
    // CLI 모드: 5틱 데모
    for (let i = 0; i < 5; i++) {
      await engine.executeTick();
    }

    console.log("\n═══════════════════════════════════════════");
    console.log("  Demo complete (5 ticks)");
    console.log("  Set WEB_ENABLED=true for live visualization");
    console.log("═══════════════════════════════════════════");

    engine.cleanup();
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
