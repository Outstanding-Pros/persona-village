/**
 * MCP Server - 페르소나 마을 MCP 서버
 *
 * 마을 내 도구(Tools)와 리소스(Resources)를 외부에 노출한다.
 * SimulationEngine에 연결하여 실제 데이터를 반환한다.
 *
 * 전송 계층: stdio (로컬) 또는 SSE 기반 HTTP (원격)
 */

import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import type { SimulationEngine } from "../simulation/engine.js";
import type { ResearchAgentClient } from "./client.js";

export function createVillageServer(
  engine?: SimulationEngine,
  researchClient?: ResearchAgentClient,
): McpServer {
  const server = new McpServer({
    name: "persona-village",
    version: "0.1.0",
  });

  // ─── Village Tools ───────────────────────────────────────

  server.tool(
    "move_to_location",
    "마을 내 특정 장소로 이동합니다. 인접한 장소로만 이동 가능합니다.",
    {
      agent_id: z.string().describe("이동할 에이전트 ID"),
      destination: z.string().describe("이동할 장소의 ID"),
    },
    async ({ agent_id, destination }) => {
      if (!engine) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ success: false, error: "Engine not connected" }) }] };
      }

      const agent = engine.getAgent(agent_id);
      if (!agent) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ success: false, error: `Agent ${agent_id} not found` }) }] };
      }

      const from = agent.getState().currentLocation;
      const moved = engine.getWorld().moveAgent(agent_id, from, destination);

      if (moved) {
        agent.setLocation(destination);
      }

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({
            success: moved,
            agent: agent.persona.name,
            from,
            to: destination,
            message: moved ? `${destination}(으)로 이동했습니다.` : "이동할 수 없는 장소입니다.",
          }),
        }],
      };
    },
  );

  server.tool(
    "speak_to_agent",
    "같은 장소에 있는 다른 에이전트에게 말을 겁니다.",
    {
      agent_id: z.string().describe("말하는 에이전트 ID"),
      target_agent_id: z.string().describe("대화 상대 에이전트의 ID"),
      topic: z.string().optional().describe("대화 주제"),
    },
    async ({ agent_id, target_agent_id, topic }) => {
      if (!engine) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ success: false, error: "Engine not connected" }) }] };
      }

      const agent = engine.getAgent(agent_id);
      const target = engine.getAgent(target_agent_id);

      if (!agent || !target) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ success: false, error: "Agent not found" }) }] };
      }

      const dialogue = await agent.converse(target, engine.getTickCount(), topic);

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({
            success: true,
            speaker: agent.persona.name,
            listener: target.persona.name,
            dialogue,
            topic,
          }),
        }],
      };
    },
  );

  server.tool(
    "observe_surroundings",
    "특정 에이전트의 현재 위치 주변 환경을 관찰합니다.",
    {
      agent_id: z.string().describe("관찰하는 에이전트 ID"),
    },
    async ({ agent_id }) => {
      if (!engine) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ success: false, error: "Engine not connected" }) }] };
      }

      const agent = engine.getAgent(agent_id);
      if (!agent) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ success: false, error: "Agent not found" }) }] };
      }

      const state = agent.getState();
      const observations = engine.getWorld().getObservationsFor(agent_id, state.currentLocation);
      const location = engine.getWorld().getLocation(state.currentLocation);

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({
            success: true,
            agent: agent.persona.name,
            location: {
              id: location?.id,
              name: location?.name,
              type: location?.type,
            },
            observations,
            nearby_agents: engine.getWorld().getAgentsAtLocation(state.currentLocation)
              .filter((id) => id !== agent_id),
          }),
        }],
      };
    },
  );

  server.tool(
    "list_agents",
    "마을의 모든 에이전트 정보를 조회합니다.",
    {},
    async () => {
      if (!engine) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ agents: [] }) }] };
      }

      const agents = engine.getAllAgents().map((a) => {
        const s = a.getState();
        return {
          id: a.id,
          name: a.persona.name,
          age: a.persona.age,
          occupation: a.persona.occupation,
          location: s.currentLocation,
          status: s.status,
          action: s.currentAction,
        };
      });

      return {
        content: [{ type: "text" as const, text: JSON.stringify({ agents, total: agents.length }) }],
      };
    },
  );

  server.tool(
    "get_village_map",
    "마을 전체 지도와 장소 정보를 조회합니다.",
    {},
    async () => {
      if (!engine) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ locations: [] }) }] };
      }

      const locations = engine.getWorld().getAllLocations().map((loc) => ({
        id: loc.id,
        name: loc.name,
        type: loc.type,
        occupants: loc.occupants,
        adjacent: loc.adjacentLocations,
        children: loc.children,
      }));

      return {
        content: [{ type: "text" as const, text: JSON.stringify({ locations, total: locations.length }) }],
      };
    },
  );

  // ─── Research Tools (리서치 에이전트 프록시) ────────────────

  server.tool(
    "conduct_survey",
    "마을 에이전트를 대상으로 설문조사를 실시하고 결과를 분석합니다.",
    {
      survey_title: z.string().describe("설문 제목"),
      questions: z.array(z.string()).describe("설문 질문 목록"),
      target_agent_ids: z.array(z.string()).optional().describe("대상 에이전트 ID (비면 전체)"),
    },
    async ({ survey_title, questions, target_agent_ids }) => {
      if (!engine) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ success: false, error: "Engine not connected" }) }] };
      }

      // 대상 에이전트 결정
      const allAgents = engine.getAllAgents();
      const targets = target_agent_ids
        ? allAgents.filter((a) => target_agent_ids.includes(a.id))
        : allAgents;

      // 각 에이전트의 페르소나 기반 응답 생성 (LLM 또는 mock)
      const { getLLM } = await import("../llm/index.js");
      const responses = [];

      for (const agent of targets) {
        const answers = [];
        for (const question of questions) {
          const text = await getLLM().chat([{
            role: "user",
            content: `You are ${agent.persona.name}, ${agent.persona.age}세 ${agent.persona.occupation}. ${agent.persona.description}\n\n설문 질문: ${question}\n\n1-2문장으로 자연스럽게 답하세요.`,
          }], { maxTokens: 128 });
          answers.push({ question, answer: text });
        }
        responses.push({
          agent_name: agent.persona.name,
          agent_occupation: agent.persona.occupation,
          answers,
        });
      }

      // 리서치 서버가 연결되어 있으면 분석 요청
      if (researchClient?.isConnected()) {
        const analysis = await researchClient.callTool("analyze_survey", {
          survey_title,
          responses,
        });
        return { content: [{ type: "text" as const, text: JSON.stringify(analysis.data) }] };
      }

      // 리서치 서버 없으면 원시 데이터 반환
      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({
            survey_title,
            respondent_count: responses.length,
            responses,
          }),
        }],
      };
    },
  );

  server.tool(
    "collect_behavioral_data",
    "에이전트의 최근 행동 데이터를 수집합니다.",
    {
      data_type: z.enum(["movement_patterns", "social_interactions", "opinion_changes"]).describe("수집할 데이터 유형"),
      agent_ids: z.array(z.string()).optional().describe("대상 에이전트 IDs (비면 전체)"),
      limit: z.number().optional().describe("최대 수집 건수"),
    },
    async ({ data_type, agent_ids, limit }) => {
      if (!engine) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ entries: [] }) }] };
      }

      const { MemoryStream } = await import("../agent/memory-stream.js");
      const stream = new MemoryStream();

      const allAgents = engine.getAllAgents();
      const targets = agent_ids
        ? allAgents.filter((a) => agent_ids.includes(a.id))
        : allAgents;

      const entries = [];
      const maxEntries = limit ?? 100;

      for (const agent of targets) {
        const memories = stream.getRecent(agent.id, Math.ceil(maxEntries / targets.length));
        const typeFilter = data_type === "social_interactions" ? "dialogue"
          : data_type === "movement_patterns" ? "action"
          : "observation";

        for (const mem of memories) {
          if (mem.type === typeFilter || data_type === "movement_patterns") {
            entries.push({
              agent_name: agent.persona.name,
              tick: mem.createdAt,
              action_type: mem.type,
              description: mem.content,
              location: agent.getState().currentLocation,
            });
          }
        }
      }

      stream.close();

      // 리서치 서버 연결 시 패턴 분석 요청
      if (researchClient?.isConnected()) {
        const analysis = await researchClient.callTool("extract_behavioral_patterns", {
          data_type,
          entries: entries.slice(0, maxEntries),
        });
        return { content: [{ type: "text" as const, text: JSON.stringify(analysis.data) }] };
      }

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({ data_type, entries: entries.slice(0, maxEntries), total: entries.length }),
        }],
      };
    },
  );

  // ─── Resources ─────────────────────────────────────────────

  server.resource(
    "village-map",
    "map://village/overview",
    async () => {
      const locations = engine?.getWorld().getAllLocations().map((l) => ({
        id: l.id, name: l.name, type: l.type, occupants: l.occupants,
      })) ?? [];

      return {
        contents: [{
          uri: "map://village/overview",
          text: JSON.stringify({ name: "페르소나 마을", locations }),
          mimeType: "application/json",
        }],
      };
    },
  );

  server.resource(
    "agent-list",
    "agents://village/list",
    async () => {
      const agents = engine?.getAllAgents().map((a) => ({
        id: a.id, name: a.persona.name, occupation: a.persona.occupation,
        location: a.getState().currentLocation,
      })) ?? [];

      return {
        contents: [{
          uri: "agents://village/list",
          text: JSON.stringify({ agents, total: agents.length }),
          mimeType: "application/json",
        }],
      };
    },
  );

  server.resource(
    "agent-memory",
    new ResourceTemplate("agents://{agentId}/memory", { list: undefined }),
    async (uri, { agentId }) => {
      let recentMemories: unknown[] = [];
      if (engine) {
        const { MemoryStream } = await import("../agent/memory-stream.js");
        const stream = new MemoryStream();
        const memories = stream.getRecent(agentId as string, 20);
        recentMemories = memories.map((m) => ({
          type: m.type,
          content: m.content,
          importance: m.importance,
          time: m.createdAt,
        }));
        stream.close();
      }

      return {
        contents: [{
          uri: uri.href,
          text: JSON.stringify({ agentId, recentMemories }),
          mimeType: "application/json",
        }],
      };
    },
  );

  return server;
}

/**
 * MCP 서버를 stdio 전송으로 실행
 */
async function main(): Promise<void> {
  const server = createVillageServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Persona Village MCP Server running on stdio");
}

const isMainModule = process.argv[1]?.endsWith("server.ts") ||
  process.argv[1]?.endsWith("server.js");
if (isMainModule) {
  main().catch(console.error);
}
