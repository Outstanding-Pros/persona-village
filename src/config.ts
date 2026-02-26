import "dotenv/config";
import type { SimulationConfig, MemoryScoringWeights } from "./types/index.js";

function envFloat(key: string, fallback: number): number {
  const v = process.env[key];
  return v ? parseFloat(v) : fallback;
}

function envInt(key: string, fallback: number): number {
  const v = process.env[key];
  return v ? parseInt(v, 10) : fallback;
}

function envStr(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

export const scoringWeights: MemoryScoringWeights = {
  recency: envFloat("WEIGHT_RECENCY", 1.0),
  importance: envFloat("WEIGHT_IMPORTANCE", 1.0),
  relevance: envFloat("WEIGHT_RELEVANCE", 1.0),
};

export const config: SimulationConfig = {
  maxAgents: envInt("MAX_AGENTS", 100),
  tickIntervalMs: envInt("SIMULATION_TICK_INTERVAL_MS", 1000),
  memoryRetrievalTopK: envInt("MEMORY_RETRIEVAL_TOP_K", 10),
  scoringWeights,
  reflectionImportanceThreshold: envFloat(
    "REFLECTION_IMPORTANCE_THRESHOLD",
    150,
  ),
  llmProvider: envStr("LLM_PROVIDER", "mock") as "anthropic" | "ollama" | "mock",
  modelId: envStr("MODEL_ID", "claude-sonnet-4-6"),
  ollamaModel: envStr("OLLAMA_MODEL", "llama3.2"),
};

export const mcpConfig = {
  serverPort: envInt("MCP_SERVER_PORT", 3100),
  transport: envStr("MCP_TRANSPORT", "stdio") as "stdio" | "sse",
  researchAgentUrl: process.env["RESEARCH_AGENT_MCP_URL"] ?? "",
};

export const dbConfig = {
  path: envStr("DB_PATH", "./data/persona-village.db"),
};

export const webConfig = {
  enabled: process.env["WEB_ENABLED"] === "true",
  port: envInt("WEB_PORT", 3000),
  wsPort: envInt("WS_PORT", 3001),
};
