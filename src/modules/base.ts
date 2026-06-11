import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export interface ToolDefinition {
  name: string;
  description?: string;
  inputSchema: object;
}

export abstract class Module {
  abstract readonly name: string;

  abstract register(server: McpServer): void;

  listTools?(): ToolDefinition[];
}
