/**
 * MCP Server - 페르소나 마을 MCP 서버
 *
 * 마을 내 도구(Tools)와 리소스(Resources)를 외부에 노출한다.
 * - Tools: 에이전트 행동, 리서치, 마을 상호작용
 * - Resources: 마을 지도, 에이전트 상태, 기억 데이터
 *
 * 전송 계층: stdio (로컬) 또는 SSE 기반 HTTP (원격)
 */

import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { villageTools } from "./tools/village-tools.js";
import { researchTools } from "./tools/research-tools.js";

export function createVillageServer(): McpServer {
  const server = new McpServer({
    name: "persona-village",
    version: "0.1.0",
  });

  // ─── Village Tools ───────────────────────────────────────

  server.tool(
    "move_to_location",
    villageTools[0].description,
    { destination: z.string().describe("이동할 장소의 ID 또는 이름") },
    async ({ destination }) => {
      // TODO: World engine과 연결하여 실제 이동 처리
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({
              success: true,
              message: `${destination}(으)로 이동했습니다.`,
            }),
          },
        ],
      };
    },
  );

  server.tool(
    "speak_to_agent",
    villageTools[1].description,
    {
      target_agent_id: z.string().describe("대화 상대 에이전트의 ID"),
      message: z.string().describe("전달할 메시지"),
      topic: z.string().optional().describe("대화 주제"),
    },
    async ({ target_agent_id, message, topic }) => {
      // TODO: Agent conversation engine과 연결
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({
              success: true,
              target: target_agent_id,
              message,
              topic,
            }),
          },
        ],
      };
    },
  );

  server.tool(
    "post_recruitment_notice",
    villageTools[2].description,
    {
      title: z.string().describe("공고 제목"),
      content: z.string().describe("상세 모집 내용"),
      location: z.string().describe("활동 장소"),
      reward: z.number().optional().describe("참여 시 제공되는 보상"),
    },
    async ({ title, content, location, reward }) => {
      // TODO: Notice board system과 연결
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({
              success: true,
              notice: { title, content, location, reward },
            }),
          },
        ],
      };
    },
  );

  server.tool(
    "observe_surroundings",
    villageTools[4].description,
    {
      focus: z.string().optional().describe("특별히 관찰할 대상"),
    },
    async ({ focus }) => {
      // TODO: World state에서 현재 위치 정보 조회
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({
              success: true,
              observations: [],
              focus,
            }),
          },
        ],
      };
    },
  );

  // ─── Research Tools (외부 리서치 에이전트 연결) ──────────

  server.tool(
    "conduct_survey",
    researchTools[0].description,
    {
      survey_title: z.string().describe("설문 제목"),
      questions: z
        .array(
          z.object({
            question: z.string(),
            type: z.enum(["open_ended", "multiple_choice", "likert_scale"]),
            options: z.array(z.string()).optional(),
          }),
        )
        .describe("설문 질문 목록"),
      target_demographics: z.record(z.unknown()).optional(),
    },
    async ({ survey_title, questions, target_demographics }) => {
      // TODO: 외부 리서치 에이전트 MCP 클라이언트로 전달
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({
              success: true,
              survey_id: `survey-${Date.now()}`,
              title: survey_title,
              question_count: questions.length,
              status: "dispatched_to_research_agent",
            }),
          },
        ],
      };
    },
  );

  server.tool(
    "conduct_interview",
    researchTools[1].description,
    {
      target_agent_id: z.string().describe("인터뷰 대상 에이전트 ID"),
      topic: z.string().describe("인터뷰 주제"),
      depth: z
        .enum(["surface", "moderate", "deep"])
        .optional()
        .describe("인터뷰 깊이"),
      rapport_strategy: z
        .enum(["active_listening", "reciprocity", "gradual_disclosure"])
        .optional()
        .describe("라포 형성 전략"),
    },
    async ({ target_agent_id, topic, depth, rapport_strategy }) => {
      // TODO: 인터뷰 엔진 + 외부 리서치 에이전트와 연결
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({
              success: true,
              interview_id: `interview-${Date.now()}`,
              target: target_agent_id,
              topic,
              depth: depth ?? "moderate",
              rapport_strategy: rapport_strategy ?? "active_listening",
              status: "in_progress",
            }),
          },
        ],
      };
    },
  );

  // ─── Resources (마을 리소스 URI) ─────────────────────────

  server.resource(
    "village-map",
    "map://village/overview",
    async () => ({
      contents: [
        {
          uri: "map://village/overview",
          text: JSON.stringify({
            name: "페르소나 마을",
            locations: [],
            description: "마을 전체 지도 개요",
          }),
          mimeType: "application/json",
        },
      ],
    }),
  );

  server.resource(
    "agent-list",
    "agents://village/list",
    async () => ({
      contents: [
        {
          uri: "agents://village/list",
          text: JSON.stringify({ agents: [], total: 0 }),
          mimeType: "application/json",
        },
      ],
    }),
  );

  // 동적 리소스: 특정 장소 상태
  server.resource(
    "location-status",
    new ResourceTemplate("map://location/{locationId}/status", {
      list: undefined,
    }),
    async (uri, { locationId }) => ({
      contents: [
        {
          uri: uri.href,
          text: JSON.stringify({
            locationId,
            occupants: [],
            objects: [],
            environment: {},
          }),
          mimeType: "application/json",
        },
      ],
    }),
  );

  // 동적 리소스: 에이전트 메모리
  server.resource(
    "agent-memory",
    new ResourceTemplate("agents://{agentId}/memory", { list: undefined }),
    async (uri, { agentId }) => ({
      contents: [
        {
          uri: uri.href,
          text: JSON.stringify({
            agentId,
            recentMemories: [],
            reflections: [],
          }),
          mimeType: "application/json",
        },
      ],
    }),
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

// 직접 실행 시 서버 시작
const isMainModule = process.argv[1]?.endsWith("server.ts") ||
  process.argv[1]?.endsWith("server.js");
if (isMainModule) {
  main().catch(console.error);
}
