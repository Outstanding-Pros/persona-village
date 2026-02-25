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
import { webConfig } from "./config.js";
import type { AgentAction, AgentState, SimulationTime } from "./types/index.js";

async function main(): Promise<void> {
  console.log("═══════════════════════════════════════════");
  console.log("  페르소나 마을 (Persona Village) v0.1.0");
  console.log("═══════════════════════════════════════════\n");

  // 1. 시뮬레이션 엔진 생성
  const engine = new SimulationEngine({
    onTick: (time: SimulationTime, agents: AgentState[]) => {
      const dateStr = time.currentDateTime.toLocaleString("ko-KR");
      const activeCount = agents.filter((a) => a.status === "active").length;
      console.log(
        `[Tick ${time.tick}] ${dateStr} | Active agents: ${activeCount}/${agents.length}`,
      );
    },
    onAgentAction: (agentId: string, action: AgentAction) => {
      console.log(`  → [${agentId}] ${action.type}: ${action.description}`);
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

  // 4. 외부 리서치 에이전트 연결 (설정되어 있는 경우)
  try {
    const researchClient = await createResearchClient();
    if (researchClient.isConnected()) {
      console.log(
        `✓ Research agent connected. Tools: ${researchClient.getAvailableTools().join(", ")}\n`,
      );
    } else {
      console.log(
        "○ Research agent not configured (set RESEARCH_AGENT_MCP_URL in .env)\n",
      );
    }
  } catch {
    console.log("○ Research agent connection skipped\n");
  }

  // 5. 웹 시각화 (옵션)
  if (webConfig.enabled) {
    console.log(
      `○ Web visualization: http://localhost:${webConfig.port} (not yet implemented)\n`,
    );
    // TODO: WebSocket 서버 시작, 매 틱마다 engine.getSnapshot() 브로드캐스트
  }

  // 6. 시뮬레이션 시작
  console.log("Starting simulation...\n");

  // Graceful shutdown
  process.on("SIGINT", () => {
    console.log("\n\nShutting down...");
    engine.cleanup();
    process.exit(0);
  });

  // 데모: 5틱만 실행
  for (let i = 0; i < 5; i++) {
    await engine.executeTick();
  }

  console.log("\n═══════════════════════════════════════════");
  console.log("  Demo complete (5 ticks)");
  console.log("  Use engine.start() for continuous simulation");
  console.log("═══════════════════════════════════════════");

  engine.cleanup();
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
