/**
 * MCP Client - 외부 유저 리서치 에이전트 연결 클라이언트
 *
 * 마을 시뮬레이션에서 외부 MCP 서버(유저 리서치 에이전트)에 연결하여
 * 리서치 기능을 사용한다.
 *
 * 핵심 흐름:
 * 마을 에이전트 → MCP Client → 외부 리서치 에이전트 MCP Server
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mcpConfig } from "../config.js";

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
   * 외부 리서치 에이전트 MCP 서버에 연결
   */
  async connect(command: string, args: string[] = []): Promise<void> {
    const transport = new StdioClientTransport({ command, args });
    await this.client.connect(transport);
    this.connected = true;

    // 사용 가능한 도구 목록 조회
    const toolsResult = await this.client.listTools();
    this.availableTools = toolsResult.tools.map((t) => t.name);

    console.error(
      `Connected to research agent. Available tools: ${this.availableTools.join(", ")}`,
    );
  }

  /**
   * SSE 기반 원격 리서치 에이전트에 연결
   */
  async connectRemote(url: string): Promise<void> {
    if (!url) {
      throw new Error(
        "RESEARCH_AGENT_MCP_URL is not configured. Set it in .env",
      );
    }
    // SSE transport는 원격 연결을 위해 별도 구현 필요
    // @modelcontextprotocol/sdk의 SSE transport 활용
    console.error(`Remote connection to ${url} - implementation pending`);
  }

  /**
   * 외부 리서치 에이전트의 도구 호출
   */
  async callTool(
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<ExternalToolResult> {
    if (!this.connected) {
      return {
        success: false,
        data: null,
        error: "Not connected to research agent",
      };
    }

    if (!this.availableTools.includes(toolName)) {
      return {
        success: false,
        data: null,
        error: `Tool '${toolName}' not available on research agent`,
      };
    }

    try {
      const result = await this.client.callTool({
        name: toolName,
        arguments: args,
      });

      return {
        success: true,
        data: result.content,
      };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * 외부 리서치 에이전트에서 리소스 읽기
   */
  async readResource(uri: string): Promise<unknown> {
    if (!this.connected) {
      throw new Error("Not connected to research agent");
    }

    const result = await this.client.readResource({ uri });
    return result.contents;
  }

  /**
   * 사용 가능한 도구 목록 조회
   */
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
 * 리서치 에이전트 클라이언트 팩토리
 *
 * 설정에 따라 로컬(stdio) 또는 원격(SSE) 연결을 생성
 */
export async function createResearchClient(): Promise<ResearchAgentClient> {
  const client = new ResearchAgentClient();

  if (mcpConfig.researchAgentUrl) {
    await client.connectRemote(mcpConfig.researchAgentUrl);
  }
  // 로컬 연결은 별도의 command/args로 connect() 호출 필요

  return client;
}
