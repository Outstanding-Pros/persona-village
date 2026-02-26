/**
 * Research Agent MCP Server - 유저 리서치 에이전트
 *
 * 마을 시뮬레이션에서 수집한 데이터를 기반으로 리서치를 수행하는 독립 MCP 서버.
 * Village MCP Client가 stdio로 연결하여 도구를 호출한다.
 *
 * 흐름: Village Server → MCP Client → [stdio] → Research Server
 *
 * 도구:
 * - analyze_survey: 설문 응답 데이터 분석
 * - analyze_interview: 인터뷰 텍스트 분석 및 인사이트 추출
 * - analyze_social_network: 에이전트 관계망 분석
 * - analyze_experiment: A/B 실험 결과 분석
 * - extract_behavioral_patterns: 행동 데이터에서 패턴 추출
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { getLLM } from "../llm/index.js";

export function createResearchServer(): McpServer {
  const server = new McpServer({
    name: "persona-village-research-agent",
    version: "0.1.0",
  });

  // ─── 설문 분석 ─────────────────────────────────────────────

  server.tool(
    "analyze_survey",
    "설문 응답 데이터를 분석하여 통계 요약과 인사이트를 생성합니다.",
    {
      survey_title: z.string(),
      responses: z.array(
        z.object({
          agent_name: z.string(),
          agent_occupation: z.string(),
          answers: z.array(
            z.object({
              question: z.string(),
              answer: z.string(),
            }),
          ),
        }),
      ),
    },
    async ({ survey_title, responses }) => {
      const summary = await analyzeSurveyResponses(survey_title, responses);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(summary) }],
      };
    },
  );

  // ─── 인터뷰 분석 ──────────────────────────────────────────

  server.tool(
    "analyze_interview",
    "인터뷰 텍스트를 분석하여 핵심 인사이트와 페르소나 특성을 추출합니다.",
    {
      agent_name: z.string(),
      agent_description: z.string(),
      interview_topic: z.string(),
      transcript: z.array(
        z.object({
          role: z.enum(["interviewer", "interviewee"]),
          content: z.string(),
        }),
      ),
    },
    async ({ agent_name, agent_description, interview_topic, transcript }) => {
      const analysis = await analyzeInterview(
        agent_name,
        agent_description,
        interview_topic,
        transcript,
      );
      return {
        content: [{ type: "text" as const, text: JSON.stringify(analysis) }],
      };
    },
  );

  // ─── 소셜 네트워크 분석 ────────────────────────────────────

  server.tool(
    "analyze_social_network",
    "에이전트 간 관계 데이터를 분석하여 네트워크 구조와 핵심 인물을 파악합니다.",
    {
      analysis_type: z.enum(["centrality", "clustering", "information_flow", "sentiment"]),
      agents: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          occupation: z.string(),
        }),
      ),
      interactions: z.array(
        z.object({
          from: z.string(),
          to: z.string(),
          type: z.enum(["dialogue", "observation", "collaboration"]),
          count: z.number(),
          sentiment: z.number().optional(),
        }),
      ),
    },
    async ({ analysis_type, agents, interactions }) => {
      const result = analyzeSocialNetwork(analysis_type, agents, interactions);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result) }],
      };
    },
  );

  // ─── A/B 실험 분석 ─────────────────────────────────────────

  server.tool(
    "analyze_experiment",
    "A/B 실험 결과 데이터를 분석하여 통계적 유의성과 결론을 도출합니다.",
    {
      experiment_name: z.string(),
      hypothesis: z.string(),
      condition_a: z.object({
        label: z.string(),
        metrics: z.array(z.number()),
      }),
      condition_b: z.object({
        label: z.string(),
        metrics: z.array(z.number()),
      }),
      metric_name: z.string(),
    },
    async ({ experiment_name, hypothesis, condition_a, condition_b, metric_name }) => {
      const result = analyzeExperiment(
        experiment_name,
        hypothesis,
        condition_a,
        condition_b,
        metric_name,
      );
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result) }],
      };
    },
  );

  // ─── 행동 패턴 추출 ───────────────────────────────────────

  server.tool(
    "extract_behavioral_patterns",
    "에이전트 행동 로그에서 반복 패턴, 이상 행동, 트렌드를 추출합니다.",
    {
      data_type: z.enum(["movement_patterns", "social_interactions", "opinion_changes"]),
      entries: z.array(
        z.object({
          agent_name: z.string(),
          tick: z.number(),
          action_type: z.string(),
          description: z.string(),
          location: z.string().optional(),
        }),
      ),
    },
    async ({ data_type, entries }) => {
      const patterns = extractBehavioralPatterns(data_type, entries);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(patterns) }],
      };
    },
  );

  return server;
}

// ─── Tool Implementations ─────────────────────────────────────

interface SurveyResponse {
  agent_name: string;
  agent_occupation: string;
  answers: Array<{ question: string; answer: string }>;
}

async function analyzeSurveyResponses(
  title: string,
  responses: SurveyResponse[],
) {
  const questionMap = new Map<string, string[]>();
  for (const resp of responses) {
    for (const ans of resp.answers) {
      const existing = questionMap.get(ans.question) ?? [];
      existing.push(`${resp.agent_name}(${resp.agent_occupation}): ${ans.answer}`);
      questionMap.set(ans.question, existing);
    }
  }

  const prompt = `다음 설문조사 결과를 분석하세요.
설문 제목: ${title}
응답자 수: ${responses.length}명

${Array.from(questionMap.entries())
  .map(([q, answers]) => `질문: ${q}\n응답:\n${answers.map((a) => `  - ${a}`).join("\n")}`)
  .join("\n\n")}

JSON으로 분석 결과를 작성하세요:
{"summary": "전체 요약", "key_findings": ["발견1", "발견2"], "sentiment_distribution": {"positive": N, "neutral": N, "negative": N}, "recommendations": ["제안1"]}`;

  const text = await getLLM().chat([{ role: "user", content: prompt }], { maxTokens: 1024 });

  try {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return { survey_title: title, respondent_count: responses.length, ...JSON.parse(match[0]) };
  } catch { /* fallthrough */ }

  return {
    survey_title: title,
    respondent_count: responses.length,
    summary: `${responses.length}명의 응답을 수집함`,
    key_findings: responses.length > 0
      ? [`${responses[0].agent_name} 등 ${responses.length}명이 응답`]
      : [],
    sentiment_distribution: { positive: 0, neutral: responses.length, negative: 0 },
    recommendations: [],
  };
}

interface TranscriptEntry {
  role: "interviewer" | "interviewee";
  content: string;
}

async function analyzeInterview(
  agentName: string,
  agentDescription: string,
  topic: string,
  transcript: TranscriptEntry[],
) {
  const formattedTranscript = transcript
    .map((t) => `${t.role === "interviewer" ? "면접자" : agentName}: ${t.content}`)
    .join("\n");

  const prompt = `다음 인터뷰를 분석하세요.
대상: ${agentName} - ${agentDescription}
주제: ${topic}

인터뷰 내용:
${formattedTranscript}

JSON으로 분석하세요:
{"key_insights": ["인사이트1"], "personality_traits": ["특성1"], "unmet_needs": ["니즈1"], "quotes": ["인용1"], "follow_up_questions": ["질문1"]}`;

  const text = await getLLM().chat([{ role: "user", content: prompt }], { maxTokens: 1024 });

  try {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return { agent_name: agentName, topic, ...JSON.parse(match[0]) };
  } catch { /* fallthrough */ }

  return {
    agent_name: agentName,
    topic,
    key_insights: [`${agentName}의 ${topic}에 대한 인터뷰 완료`],
    personality_traits: [],
    unmet_needs: [],
    quotes: transcript.filter((t) => t.role === "interviewee").map((t) => t.content).slice(0, 3),
    follow_up_questions: [],
  };
}

interface AgentNode {
  id: string;
  name: string;
  occupation: string;
}

interface InteractionEdge {
  from: string;
  to: string;
  type: string;
  count: number;
  sentiment?: number;
}

function analyzeSocialNetwork(
  analysisType: string,
  agents: AgentNode[],
  interactions: InteractionEdge[],
) {
  const agentMap = new Map(agents.map((a) => [a.id, a]));

  // 각 에이전트의 연결 수 계산 (degree centrality)
  const degrees = new Map<string, number>();
  for (const agent of agents) degrees.set(agent.id, 0);
  for (const edge of interactions) {
    degrees.set(edge.from, (degrees.get(edge.from) ?? 0) + edge.count);
    degrees.set(edge.to, (degrees.get(edge.to) ?? 0) + edge.count);
  }

  // 중심성 순 정렬
  const centralityRanking = Array.from(degrees.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id, degree]) => ({
      agent: agentMap.get(id)?.name ?? id,
      occupation: agentMap.get(id)?.occupation ?? "unknown",
      degree,
    }));

  // 감성 분석
  const sentimentEdges = interactions.filter((e) => e.sentiment !== undefined);
  const avgSentiment = sentimentEdges.length > 0
    ? sentimentEdges.reduce((sum, e) => sum + (e.sentiment ?? 0), 0) / sentimentEdges.length
    : 0;

  // 클러스터링: 가장 많이 상호작용하는 쌍 찾기
  const topPairs = interactions
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((e) => ({
      pair: [agentMap.get(e.from)?.name ?? e.from, agentMap.get(e.to)?.name ?? e.to],
      interaction_count: e.count,
      type: e.type,
    }));

  return {
    analysis_type: analysisType,
    node_count: agents.length,
    edge_count: interactions.length,
    centrality_ranking: centralityRanking,
    average_sentiment: Math.round(avgSentiment * 100) / 100,
    top_connections: topPairs,
    network_density: agents.length > 1
      ? interactions.length / (agents.length * (agents.length - 1))
      : 0,
  };
}

function analyzeExperiment(
  name: string,
  hypothesis: string,
  conditionA: { label: string; metrics: number[] },
  conditionB: { label: string; metrics: number[] },
  metricName: string,
) {
  const meanA = conditionA.metrics.length > 0
    ? conditionA.metrics.reduce((s, v) => s + v, 0) / conditionA.metrics.length
    : 0;
  const meanB = conditionB.metrics.length > 0
    ? conditionB.metrics.reduce((s, v) => s + v, 0) / conditionB.metrics.length
    : 0;

  const stdA = std(conditionA.metrics, meanA);
  const stdB = std(conditionB.metrics, meanB);

  // Welch's t-test (간이)
  const nA = conditionA.metrics.length;
  const nB = conditionB.metrics.length;
  const seA = nA > 0 ? (stdA * stdA) / nA : 0;
  const seB = nB > 0 ? (stdB * stdB) / nB : 0;
  const tStat = (seA + seB) > 0 ? (meanA - meanB) / Math.sqrt(seA + seB) : 0;
  const significant = Math.abs(tStat) > 1.96; // p < 0.05 근사

  return {
    experiment_name: name,
    hypothesis,
    metric: metricName,
    condition_a: { label: conditionA.label, mean: round(meanA), std: round(stdA), n: nA },
    condition_b: { label: conditionB.label, mean: round(meanB), std: round(stdB), n: nB },
    t_statistic: round(tStat),
    significant,
    effect_size: round(meanA - meanB),
    conclusion: significant
      ? `${conditionA.label}과 ${conditionB.label} 간에 통계적으로 유의한 차이가 있습니다 (t=${round(tStat)}).`
      : `${conditionA.label}과 ${conditionB.label} 간에 유의한 차이가 없습니다.`,
  };
}

interface BehaviorEntry {
  agent_name: string;
  tick: number;
  action_type: string;
  description: string;
  location?: string;
}

function extractBehavioralPatterns(
  dataType: string,
  entries: BehaviorEntry[],
) {
  // 에이전트별 행동 빈도
  const agentActions = new Map<string, Map<string, number>>();
  const locationFreq = new Map<string, number>();

  for (const entry of entries) {
    // 에이전트별 행동 타입 카운트
    if (!agentActions.has(entry.agent_name)) {
      agentActions.set(entry.agent_name, new Map());
    }
    const actions = agentActions.get(entry.agent_name)!;
    actions.set(entry.action_type, (actions.get(entry.action_type) ?? 0) + 1);

    // 장소별 빈도
    if (entry.location) {
      locationFreq.set(entry.location, (locationFreq.get(entry.location) ?? 0) + 1);
    }
  }

  // 에이전트별 행동 요약
  const agentSummaries = Array.from(agentActions.entries()).map(([name, actions]) => ({
    agent: name,
    dominant_action: Array.from(actions.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "none",
    action_distribution: Object.fromEntries(actions),
    total_actions: Array.from(actions.values()).reduce((s, v) => s + v, 0),
  }));

  // 인기 장소
  const hotspots = Array.from(locationFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([loc, count]) => ({ location: loc, visit_count: count }));

  return {
    data_type: dataType,
    total_entries: entries.length,
    time_range: entries.length > 0
      ? { from_tick: entries[0].tick, to_tick: entries[entries.length - 1].tick }
      : null,
    agent_summaries: agentSummaries,
    hotspot_locations: hotspots,
    unique_agents: agentActions.size,
  };
}

function std(values: number[], mean: number): number {
  if (values.length <= 1) return 0;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

// ─── Standalone 실행 ─────────────────────────────────────────

async function main(): Promise<void> {
  const server = createResearchServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Research Agent MCP Server running on stdio");
}

const isMainModule = process.argv[1]?.endsWith("research-server.ts") ||
  process.argv[1]?.endsWith("research-server.js");
if (isMainModule) {
  main().catch(console.error);
}
