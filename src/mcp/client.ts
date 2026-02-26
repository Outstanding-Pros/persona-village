/**
 * MCP Client - 외부 유저 리서치 에이전트 연결 클라이언트
 *
 * 마을 시뮬레이션에서 외부 MCP 서버(유저 리서치 에이전트)에 연결하여
 * 리서치 기능을 사용한다.
 *
 * 핵심 흐름:
 * Village MCP Server → MCP Client → [stdio] → Research Agent MCP Server
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export interface ExternalToolResult {
  success: boolean;
  data: unknown;
  error?: string;
}

export class ResearchAgentClient {
  private client: Client;
  private connected = false;
  private availableTools: string[] = [];

  constructor() {
    this.client = new Client({
      name: "persona-village-client",
      version: "0.1.0",
    });
  }

  /**
   * 외부 리서치 에이전트 MCP 서버에 stdio로 연결
   */
  async connect(command: string, args: string[] = []): Promise<void> {
    const transport = new StdioClientTransport({ command, args });
    await this.client.connect(transport);
    this.connected = true;

    const toolsResult = await this.client.listTools();
    this.availableTools = toolsResult.tools.map((t) => t.name);

    console.log(
      `✓ Research agent connected. Tools: ${this.availableTools.join(", ")}`,
    );
  }

  /**
   * 외부 리서치 에이전트의 도구 호출
   */
  async callTool(
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<ExternalToolResult> {
    if (!this.connected) {
      return { success: false, data: null, error: "Not connected to research agent" };
    }

    if (!this.availableTools.includes(toolName)) {
      return { success: false, data: null, error: `Tool '${toolName}' not available` };
    }

    try {
      const result = await this.client.callTool({ name: toolName, arguments: args });
      return { success: true, data: result.content };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  getAvailableTools(): string[] {
    return [...this.availableTools];
  }

  isConnected(): boolean {
    return this.connected;
  }

  async disconnect(): Promise<void> {
    if (this.connected) {
      await this.client.close();
      this.connected = false;
    }
  }
}

/**
 * 리서치 에이전트 클라이언트 생성 및 연결
 *
 * research-server.ts를 자식 프로세스로 실행하여 stdio MCP 연결
 */
export async function createResearchClient(): Promise<ResearchAgentClient> {
  const client = new ResearchAgentClient();

  try {
    await client.connect("npx", ["tsx", "src/mcp/research-server.ts"]);
  } catch (error) {
    console.log("○ Research agent connection failed (non-critical)");
  }

  return client;
}
