/**
 * 페르소나 마을 프로젝트 - Core Type Definitions
 *
 * 생성형 에이전트 아키텍처의 핵심 타입:
 * - Memory Stream (기억 스트림)
 * - Reflection (성찰)
 * - Planning (계획)
 * - Persona (페르소나)
 * - World (월드/마을)
 */

// ─── Memory Stream ───────────────────────────────────────────

export interface MemoryRecord {
  id: string;
  agentId: string;
  type: "observation" | "action" | "dialogue" | "reflection";
  content: string;
  embedding?: number[];
  importance: number; // 1-10 LLM-rated poignancy
  createdAt: number; // simulation timestamp
  lastAccessedAt: number;
  metadata: MemoryMetadata;
}

export interface MemoryMetadata {
  location?: string;
  involvedAgents?: string[];
  parentReflectionId?: string;
  sourceMemoryIds?: string[]; // for reflections: which memories triggered this
}

export interface MemoryRetrievalQuery {
  agentId: string;
  query: string;
  queryEmbedding?: number[];
  topK: number;
}

export interface MemoryScore {
  memoryId: string;
  recency: number;
  importance: number;
  relevance: number;
  total: number;
}

export interface MemoryScoringWeights {
  recency: number;
  importance: number;
  relevance: number;
}

// ─── Reflection ──────────────────────────────────────────────

export interface Reflection {
  id: string;
  agentId: string;
  insight: string;
  sourceMemoryIds: string[];
  depth: number; // reflection depth (reflections on reflections)
  createdAt: number;
}

// ─── Planning ────────────────────────────────────────────────

export interface Plan {
  id: string;
  agentId: string;
  description: string;
  startTime: number;
  endTime: number;
  location: string;
  status: "pending" | "active" | "completed" | "cancelled";
  subPlans: Plan[];
  createdAt: number;
}

export interface DailyAgenda {
  agentId: string;
  date: string; // simulation date
  plans: Plan[];
}

// ─── Persona ─────────────────────────────────────────────────

export interface Persona {
  id: string;
  name: string;
  age: number;
  traits: string[];
  occupation: string;
  description: string; // core identity description
  coreMemories: string[]; // foundational memories from interview data
  values: string[];
  relationships: Relationship[];
  economicStatus: EconomicStatus;
}

export interface Relationship {
  targetAgentId: string;
  type: "family" | "friend" | "colleague" | "acquaintance" | "stranger";
  sentiment: number; // -1.0 to 1.0
  description: string;
}

export interface EconomicStatus {
  income: number;
  savings: number;
  occupation: string;
  employmentStatus: "employed" | "unemployed" | "self-employed" | "retired";
}

// ─── Agent ───────────────────────────────────────────────────

export interface AgentState {
  id: string;
  persona: Persona;
  currentLocation: string;
  currentAction: string;
  currentPlan: Plan | null;
  status: "active" | "sleeping" | "idle";
  energy: number; // 0-100
  mood: number; // -1.0 to 1.0
  simulationTime: number;
}

export interface AgentAction {
  type: "move" | "speak" | "interact" | "observe" | "think" | "use_tool";
  description: string;
  target?: string; // agent id or location
  toolName?: string;
  toolArgs?: Record<string, unknown>;
}

// ─── World / Map ─────────────────────────────────────────────

export interface WorldState {
  time: SimulationTime;
  locations: Map<string, Location>;
  agents: Map<string, AgentState>;
  globalEvents: WorldEvent[];
}

export interface SimulationTime {
  tick: number;
  minutesPerTick: number;
  currentDateTime: Date;
}

export interface Location {
  id: string;
  name: string;
  type: LocationType;
  description: string;
  parentId?: string; // hierarchical: town > building > room
  children: string[];
  adjacentLocations: string[];
  occupants: string[]; // agent ids
  objects: WorldObject[];
  environment: EnvironmentState;
}

export type LocationType =
  | "town"
  | "district"
  | "building"
  | "room"
  | "outdoor"
  | "road";

export interface WorldObject {
  id: string;
  name: string;
  description: string;
  state: Record<string, unknown>;
  interactable: boolean;
}

export interface EnvironmentState {
  temperature?: number;
  noise?: number;
  crowdedness?: number;
  timeOfDay?: "morning" | "afternoon" | "evening" | "night";
}

export interface WorldEvent {
  id: string;
  type: string;
  description: string;
  affectedLocations: string[];
  affectedAgents: string[];
  timestamp: number;
}

// ─── MCP Tool Definitions ────────────────────────────────────

export interface VillageTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

// ─── Simulation Config ───────────────────────────────────────

export interface SimulationConfig {
  maxAgents: number;
  tickIntervalMs: number;
  memoryRetrievalTopK: number;
  scoringWeights: MemoryScoringWeights;
  reflectionImportanceThreshold: number;
  llmProvider: "anthropic" | "ollama" | "mock";
  modelId: string;
  ollamaModel: string;
}

// ─── Participation Utility (ABM) ─────────────────────────────

export interface ParticipationFactors {
  busyness: number;
  interest: number;
  incentive: number;
  socialPressure: number;
  economicNeed: number;
}

export interface UtilityWeights {
  [factor: string]: number;
}
