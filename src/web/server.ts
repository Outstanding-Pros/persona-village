/**
 * Web Visualization Server
 *
 * - HTTP: 정적 파일 서빙 (public/)
 * - WebSocket: 실시간 시뮬레이션 상태 브로드캐스트
 */

import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import { webConfig } from "../config.js";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

export class VillageWebServer {
  private wss: WebSocketServer | null = null;
  private clients: Set<WebSocket> = new Set();
  private onSelectAgent?: (ws: WebSocket, agentId: string) => void;

  /**
   * HTTP + WebSocket 서버 시작
   */
  async start(opts?: {
    onSelectAgent?: (ws: WebSocket, agentId: string) => void;
  }): Promise<void> {
    this.onSelectAgent = opts?.onSelectAgent;

    // HTTP - 정적 파일 서빙
    const httpServer = createServer(this.handleHttp);
    httpServer.listen(webConfig.port, () => {
      console.log(`✓ Web UI: http://localhost:${webConfig.port}`);
    });

    // WebSocket - 실시간 브로드캐스트
    this.wss = new WebSocketServer({ server: httpServer });

    this.wss.on("connection", (ws) => {
      this.clients.add(ws);
      ws.on("close", () => this.clients.delete(ws));
      ws.on("message", (data) => {
        try {
          const msg = JSON.parse(data.toString());
          this.handleClientMessage(ws, msg);
        } catch { /* ignore */ }
      });
    });

    console.log(`✓ WebSocket: ws://localhost:${webConfig.port}`);
  }

  broadcast(snapshot: Record<string, unknown>): void {
    const data = JSON.stringify({ type: "simulation_update", payload: snapshot });
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    }
  }

  sendAgentDetail(ws: WebSocket, detail: Record<string, unknown>): void {
    ws.send(JSON.stringify({ type: "agent_detail", payload: detail }));
  }

  private handleHttp = async (req: IncomingMessage, res: ServerResponse) => {
    let filePath = req.url === "/" ? "/index.html" : req.url ?? "/index.html";
    filePath = join(process.cwd(), "public", filePath);

    const ext = extname(filePath);
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";

    try {
      const content = await readFile(filePath);
      res.writeHead(200, { "Content-Type": contentType });
      res.end(content);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
    }
  };

  private handleClientMessage(ws: WebSocket, msg: Record<string, unknown>): void {
    switch (msg.type) {
      case "select_agent":
        if (typeof msg.agentId === "string" && this.onSelectAgent) {
          this.onSelectAgent(ws, msg.agentId);
        }
        break;
      case "ping":
        ws.send(JSON.stringify({ type: "pong" }));
        break;
    }
  }

  stop(): void {
    for (const client of this.clients) client.close();
    this.clients.clear();
    this.wss?.close();
  }
}
