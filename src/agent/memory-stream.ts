/**
 * Memory Stream - 기억 스트림
 *
 * 에이전트의 모든 관찰, 행동, 대화를 시간순으로 기록하고,
 * Recency × Importance × Relevance 가중 점수로 검색한다.
 *
 * score = α_recency · recency + α_importance · importance + α_relevance · relevance
 */

import Database from "better-sqlite3";
import { v4 as uuid } from "uuid";
import type {
  MemoryRecord,
  MemoryRetrievalQuery,
  MemoryScore,
  MemoryScoringWeights,
  MemoryMetadata,
} from "../types/index.js";
import { config, dbConfig } from "../config.js";
import { embed } from "../llm/embeddings.js";

export class MemoryStream {
  private db: Database.Database;
  private weights: MemoryScoringWeights;
  private decayFactor: number;

  constructor(weights?: MemoryScoringWeights, decayFactor = 0.995) {
    this.db = new Database(dbConfig.path);
    this.weights = weights ?? config.scoringWeights;
    this.decayFactor = decayFactor;
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        type TEXT NOT NULL,
        content TEXT NOT NULL,
        embedding TEXT,
        importance INTEGER NOT NULL DEFAULT 5,
        created_at REAL NOT NULL,
        last_accessed_at REAL NOT NULL,
        metadata TEXT NOT NULL DEFAULT '{}',
        CONSTRAINT valid_type CHECK (type IN ('observation', 'action', 'dialogue', 'reflection'))
      );
      CREATE INDEX IF NOT EXISTS idx_memories_agent ON memories(agent_id);
      CREATE INDEX IF NOT EXISTS idx_memories_agent_type ON memories(agent_id, type);
      CREATE INDEX IF NOT EXISTS idx_memories_created ON memories(created_at DESC);
    `);
  }

  /**
   * 기억을 스트림에 추가
   */
  add(
    agentId: string,
    type: MemoryRecord["type"],
    content: string,
    importance: number,
    simulationTime: number,
    metadata: MemoryMetadata = {},
    embedding?: number[],
  ): MemoryRecord {
    // 임베딩이 없으면 로컬 n-gram 해싱으로 자동 생성
    const vec = embedding ?? embed(content);

    const record: MemoryRecord = {
      id: uuid(),
      agentId,
      type,
      content,
      embedding: vec,
      importance: Math.max(1, Math.min(10, Math.round(importance))),
      createdAt: simulationTime,
      lastAccessedAt: simulationTime,
      metadata,
    };

    this.db
      .prepare(
        `INSERT INTO memories (id, agent_id, type, content, embedding, importance, created_at, last_accessed_at, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.id,
        record.agentId,
        record.type,
        record.content,
        JSON.stringify(vec),
        record.importance,
        record.createdAt,
        record.lastAccessedAt,
        JSON.stringify(record.metadata),
      );

    return record;
  }

  /**
   * 다차원 기억 검색 - Recency × Importance × Relevance
   *
   * 최신성: e^(-k·Δt) 지수 감쇠
   * 중요도: 1-10 정규화
   * 관련성: 코사인 유사도 (임베딩 제공 시)
   */
  retrieve(
    query: MemoryRetrievalQuery,
    currentTime: number,
  ): { memory: MemoryRecord; score: MemoryScore }[] {
    // 쿼리 텍스트를 자동 임베딩 (명시적 queryEmbedding이 없으면)
    if (!query.queryEmbedding && query.query) {
      query = { ...query, queryEmbedding: embed(query.query) };
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM memories WHERE agent_id = ? ORDER BY created_at DESC LIMIT 1000`,
      )
      .all(query.agentId) as RawMemoryRow[];

    const scored = rows.map((row) => {
      const memory = this.rowToRecord(row);
      const score = this.scoreMemory(memory, query, currentTime);
      return { memory, score };
    });

    scored.sort((a, b) => b.score.total - a.score.total);

    const topK = scored.slice(0, query.topK);

    // 접근 시간 갱신
    const updateStmt = this.db.prepare(
      `UPDATE memories SET last_accessed_at = ? WHERE id = ?`,
    );
    for (const { memory } of topK) {
      updateStmt.run(currentTime, memory.id);
    }

    return topK;
  }

  /**
   * 특정 에이전트의 최근 기억 중요도 합계 (성찰 트리거용)
   */
  getRecentImportanceSum(
    agentId: string,
    sinceTime: number,
  ): number {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(importance), 0) as total
         FROM memories WHERE agent_id = ? AND created_at >= ?`,
      )
      .get(agentId, sinceTime) as { total: number };
    return row.total;
  }

  /**
   * 에이전트의 최근 기억 조회
   */
  getRecent(agentId: string, limit: number): MemoryRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM memories WHERE agent_id = ? ORDER BY created_at DESC LIMIT ?`,
      )
      .all(agentId, limit) as RawMemoryRow[];
    return rows.map((r) => this.rowToRecord(r));
  }

  /**
   * 성찰 기억만 조회
   */
  getReflections(agentId: string, limit = 20): MemoryRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM memories WHERE agent_id = ? AND type = 'reflection'
         ORDER BY created_at DESC LIMIT ?`,
      )
      .all(agentId, limit) as RawMemoryRow[];
    return rows.map((r) => this.rowToRecord(r));
  }

  private scoreMemory(
    memory: MemoryRecord,
    query: MemoryRetrievalQuery,
    currentTime: number,
  ): MemoryScore {
    // 최신성: e^(-k·Δt)
    const timeDelta = currentTime - memory.lastAccessedAt;
    const recency = Math.pow(this.decayFactor, timeDelta);

    // 중요도: 1-10 → 0-1 정규화
    const importance = memory.importance / 10;

    // 관련성: 코사인 유사도 (임베딩이 없으면 기본값 0.5)
    let relevance = 0.5;
    if (query.queryEmbedding && memory.embedding) {
      relevance = cosineSimilarity(query.queryEmbedding, memory.embedding);
    }

    const total =
      this.weights.recency * recency +
      this.weights.importance * importance +
      this.weights.relevance * relevance;

    return {
      memoryId: memory.id,
      recency,
      importance,
      relevance,
      total,
    };
  }

  private rowToRecord(row: RawMemoryRow): MemoryRecord {
    return {
      id: row.id,
      agentId: row.agent_id,
      type: row.type as MemoryRecord["type"],
      content: row.content,
      embedding: row.embedding ? JSON.parse(row.embedding) : undefined,
      importance: row.importance,
      createdAt: row.created_at,
      lastAccessedAt: row.last_accessed_at,
      metadata: JSON.parse(row.metadata),
    };
  }

  close(): void {
    this.db.close();
  }
}

interface RawMemoryRow {
  id: string;
  agent_id: string;
  type: string;
  content: string;
  embedding: string | null;
  importance: number;
  created_at: number;
  last_accessed_at: number;
  metadata: string;
}

/**
 * 코사인 유사도 계산
 */
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  return denominator === 0 ? 0 : dotProduct / denominator;
}
