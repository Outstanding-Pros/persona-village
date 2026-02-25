/**
 * Web Visualization Server - 게더타운 스타일 웹 시각화
 *
 * 시뮬레이션 상태를 실시간으로 웹 클라이언트에 전달한다.
 *
 * 아키텍처:
 * - HTTP 서버: 정적 파일 (HTML, JS, 에셋) 제공
 * - WebSocket 서버: 실시간 에이전트 상태 브로드캐스트
 *
 * 웹 클라이언트 (추후 구현):
 * - Phaser.js 기반 2D 타일맵 렌더링
 * - 에이전트 스프라이트 이동 애니메이션
 * - 대화 버블 표시
 * - 에이전트 클릭 시 상세 정보 패널 (기억, 계획, 관계)
 *
 * 기술적 검증: ✅ 가능
 * - Phaser.js는 2D 타일 기반 렌더링에 최적화
 * - WebSocket으로 실시간 동기화 가능
 * - Stanford Smallville 프로젝트가 동일한 접근법으로 구현 선례
 * - viewport culling과 agent sleeping으로 다수 에이전트 처리 가능
 */

import { createServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { webConfig } from "../config.js";

export interface WebServerOptions {
  httpPort: number;
  wsPort: number;
}

export class VillageWebServer {
  private wss: WebSocketServer | null = null;
  private clients: Set<WebSocket> = new Set();

  async start(options?: Partial<WebServerOptions>): Promise<void> {
    const wsPort = options?.wsPort ?? webConfig.wsPort;

    // WebSocket 서버 - 실시간 상태 브로드캐스트
    this.wss = new WebSocketServer({ port: wsPort });

    this.wss.on("connection", (ws) => {
      this.clients.add(ws);
      console.log(
        `Web client connected. Total clients: ${this.clients.size}`,
      );

      ws.on("close", () => {
        this.clients.delete(ws);
      });

      ws.on("message", (data) => {
        // 클라이언트로부터의 메시지 처리 (에이전트 선택, 줌, 필터 등)
        try {
          const message = JSON.parse(data.toString());
          this.handleClientMessage(ws, message);
        } catch {
          // ignore malformed messages
        }
      });
    });

    console.log(`WebSocket server running on ws://localhost:${wsPort}`);
  }

  /**
   * 시뮬레이션 상태를 모든 웹 클라이언트에 브로드캐스트
   */
  broadcast(snapshot: Record<string, unknown>): void {
    const data = JSON.stringify({
      type: "simulation_update",
      payload: snapshot,
      timestamp: Date.now(),
    });

    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    }
  }

  /**
   * 특정 에이전트의 상세 정보 전송
   */
  sendAgentDetail(ws: WebSocket, agentDetail: Record<string, unknown>): void {
    ws.send(
      JSON.stringify({
        type: "agent_detail",
        payload: agentDetail,
        timestamp: Date.now(),
      }),
    );
  }

  private handleClientMessage(
    ws: WebSocket,
    message: Record<string, unknown>,
  ): void {
    switch (message.type) {
      case "select_agent":
        // TODO: 에이전트 상세 정보 조회 및 전송
        break;
      case "ping":
        ws.send(JSON.stringify({ type: "pong" }));
        break;
    }
  }

  stop(): void {
    for (const client of this.clients) {
      client.close();
    }
    this.clients.clear();
    this.wss?.close();
  }
}
