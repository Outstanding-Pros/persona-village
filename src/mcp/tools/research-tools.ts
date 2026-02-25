/**
 * Research Tools - 외부 유저 리서치 에이전트 연결 MCP 도구
 *
 * 마을 에이전트가 외부 유저 리서치 에이전트에 연결되어
 * 실제 사용자 경험 데이터를 수집하고 분석한다.
 *
 * 이 도구들은 외부 MCP 서버(리서치 에이전트)가 제공하는 기능을
 * 마을 에이전트가 사용할 수 있도록 프록시한다.
 */

import type { VillageTool } from "../../types/index.js";

export const researchTools: VillageTool[] = [
  {
    name: "conduct_survey",
    description:
      "마을 주민(에이전트)을 대상으로 설문조사를 실시합니다. 외부 리서치 에이전트와 연동하여 설문 결과를 분석합니다.",
    inputSchema: {
      type: "object",
      properties: {
        survey_title: { type: "string", description: "설문 제목" },
        questions: {
          type: "array",
          items: {
            type: "object",
            properties: {
              question: { type: "string" },
              type: {
                type: "string",
                enum: ["open_ended", "multiple_choice", "likert_scale"],
              },
              options: {
                type: "array",
                items: { type: "string" },
                description: "multiple_choice인 경우 선택지",
              },
            },
            required: ["question", "type"],
          },
          description: "설문 질문 목록",
        },
        target_demographics: {
          type: "object",
          description: "대상 인구통계 필터 (선택사항)",
        },
      },
      required: ["survey_title", "questions"],
    },
  },
  {
    name: "conduct_interview",
    description:
      "특정 에이전트와 심층 인터뷰를 수행합니다. 라포 형성 프로토콜을 적용합니다.",
    inputSchema: {
      type: "object",
      properties: {
        target_agent_id: {
          type: "string",
          description: "인터뷰 대상 에이전트 ID",
        },
        topic: { type: "string", description: "인터뷰 주제" },
        depth: {
          type: "string",
          enum: ["surface", "moderate", "deep"],
          description: "인터뷰 깊이",
        },
        rapport_strategy: {
          type: "string",
          enum: ["active_listening", "reciprocity", "gradual_disclosure"],
          description: "라포 형성 전략",
        },
      },
      required: ["target_agent_id", "topic"],
    },
  },
  {
    name: "analyze_social_network",
    description:
      "마을 내 에이전트들의 사회적 관계망을 분석합니다. 외부 리서치 에이전트가 네트워크 분석을 수행합니다.",
    inputSchema: {
      type: "object",
      properties: {
        analysis_type: {
          type: "string",
          enum: [
            "centrality",
            "clustering",
            "information_flow",
            "sentiment",
          ],
          description: "분석 유형",
        },
        scope: {
          type: "string",
          enum: ["full_village", "neighborhood", "custom"],
          description: "분석 범위",
        },
        agent_ids: {
          type: "array",
          items: { type: "string" },
          description: "custom 범위일 때 대상 에이전트 IDs",
        },
      },
      required: ["analysis_type", "scope"],
    },
  },
  {
    name: "run_ab_experiment",
    description:
      "마을 환경에서 A/B 실험을 실행합니다. 두 가지 조건에서 에이전트 행동을 비교합니다.",
    inputSchema: {
      type: "object",
      properties: {
        experiment_name: { type: "string", description: "실험 이름" },
        hypothesis: { type: "string", description: "가설" },
        condition_a: { type: "string", description: "조건 A 설명" },
        condition_b: { type: "string", description: "조건 B 설명" },
        target_metric: {
          type: "string",
          description: "측정 지표 (예: participation_rate, sentiment_change)",
        },
        sample_size: {
          type: "number",
          description: "각 조건의 에이전트 수",
        },
      },
      required: [
        "experiment_name",
        "hypothesis",
        "condition_a",
        "condition_b",
        "target_metric",
      ],
    },
  },
  {
    name: "collect_behavioral_data",
    description:
      "에이전트의 행동 데이터를 수집하여 외부 리서치 에이전트에 전달합니다.",
    inputSchema: {
      type: "object",
      properties: {
        data_type: {
          type: "string",
          enum: [
            "movement_patterns",
            "social_interactions",
            "economic_transactions",
            "opinion_changes",
          ],
          description: "수집할 데이터 유형",
        },
        duration_ticks: {
          type: "number",
          description: "데이터 수집 기간 (틱 수)",
        },
        agent_ids: {
          type: "array",
          items: { type: "string" },
          description: "대상 에이전트 IDs (비어있으면 전체)",
        },
      },
      required: ["data_type", "duration_ticks"],
    },
  },
];
