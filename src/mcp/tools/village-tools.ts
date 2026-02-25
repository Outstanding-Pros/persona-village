/**
 * Village Tools - 마을 상호작용 MCP 도구 정의
 *
 * 에이전트가 마을 내에서 수행할 수 있는 도구들.
 * JSON Schema로 정의되어 LLM이 도구 사용법을 이해한다.
 */

import type { VillageTool } from "../../types/index.js";

export const villageTools: VillageTool[] = [
  {
    name: "move_to_location",
    description:
      "마을 내 특정 장소로 이동합니다. 인접한 장소로만 이동 가능합니다.",
    inputSchema: {
      type: "object",
      properties: {
        destination: {
          type: "string",
          description: "이동할 장소의 ID 또는 이름",
        },
      },
      required: ["destination"],
    },
  },
  {
    name: "speak_to_agent",
    description:
      "같은 장소에 있는 다른 에이전트에게 말을 겁니다. 대화가 시작됩니다.",
    inputSchema: {
      type: "object",
      properties: {
        target_agent_id: {
          type: "string",
          description: "대화 상대 에이전트의 ID",
        },
        message: {
          type: "string",
          description: "전달할 메시지",
        },
        topic: {
          type: "string",
          description: "대화 주제 (선택사항)",
        },
      },
      required: ["target_agent_id", "message"],
    },
  },
  {
    name: "post_recruitment_notice",
    description:
      "마을 내 특정 활동에 참여할 주민을 모집하기 위해 게시판에 공고를 올립니다.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "공고 제목" },
        content: { type: "string", description: "상세 모집 내용" },
        location: { type: "string", description: "활동 장소" },
        reward: { type: "number", description: "참여 시 제공되는 보상" },
      },
      required: ["title", "content", "location"],
    },
  },
  {
    name: "interact_with_object",
    description: "현재 장소에 있는 물건과 상호작용합니다.",
    inputSchema: {
      type: "object",
      properties: {
        object_id: {
          type: "string",
          description: "상호작용할 물건의 ID",
        },
        action: {
          type: "string",
          description: "수행할 동작 (예: 'use', 'examine', 'pick_up')",
        },
      },
      required: ["object_id", "action"],
    },
  },
  {
    name: "observe_surroundings",
    description: "현재 위치의 주변 환경, 사람, 물건을 관찰합니다.",
    inputSchema: {
      type: "object",
      properties: {
        focus: {
          type: "string",
          description: "특별히 관찰할 대상 (선택사항)",
        },
      },
    },
  },
  {
    name: "check_notice_board",
    description: "마을 게시판의 공고를 확인합니다.",
    inputSchema: {
      type: "object",
      properties: {
        filter: {
          type: "string",
          description: "검색 필터 (선택사항)",
        },
      },
    },
  },
];
