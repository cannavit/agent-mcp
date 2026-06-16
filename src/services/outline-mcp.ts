import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { config } from "../config/env.js";
import type { MCPToolDefinition, MCPToolInputSchema } from "../mcp-tools/tools/types.js";

interface OutlineToolInfo {
  name: string;
  description?: string;
  inputSchema: {
    type: "object";
    properties?: Record<string, unknown>;
    required?: string[];
  };
}

interface OutlineCallResult {
  content: Array<{ type: string; text?: string }>;
  isError?: boolean;
}

function normalizeProperties(properties: Record<string, unknown> | undefined): MCPToolInputSchema["properties"] {
  const result: MCPToolInputSchema["properties"] = {};
  if (!properties) return result;
  for (const [key, val] of Object.entries(properties)) {
    const prop = val as Record<string, unknown> || {};
    const propType = (prop.type as string) || "string";
    result[key] = {
      type: propType,
      description: (prop.description as string) || "",
      ...(propType === "array" && prop.items ? { items: prop.items as Record<string, unknown> } : {}),
    };
  }
  return result;
}

export class OutlineMcpClient {
  private client: Client | null = null;
  private transport: StreamableHTTPClientTransport | null = null;
  private _tools: OutlineToolInfo[] | null = null;
  private _ready = false;

  get isConfigured(): boolean {
    return !!config.outlineMcpUrl && !!config.outlineApiKey;
  }

  get isReady(): boolean {
    return this._ready;
  }

  getCachedTools(): OutlineToolInfo[] {
    return this._tools || [];
  }

  async initialize(): Promise<void> {
    if (this._ready) return;

    this.transport = new StreamableHTTPClientTransport(
      new URL(config.outlineMcpUrl!),
      {
        requestInit: {
          headers: {
            Authorization: `Bearer ${config.outlineApiKey}`,
            "Content-Type": "application/json",
          },
        },
      },
    );

    this.client = new Client(
      { name: "kb-mcp-outline-client", version: "1.0.0" },
      { capabilities: {} },
    );

    await this.client.connect(this.transport);

    const result = await this.client.listTools();
    this._tools = result.tools as OutlineToolInfo[];
    this._ready = true;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<OutlineCallResult> {
    if (!this.client || !this._ready) {
      throw new Error("Outline MCP client not initialized");
    }
    const result = await this.client.callTool({ name, arguments: args });
    return result as unknown as OutlineCallResult;
  }

  getToolDefinitions(): MCPToolDefinition[] {
    if (!this._tools) return [];
    return this._tools.map((tool) => ({
      name: `outline_${tool.name}`,
      description: tool.description || `Outline tool: ${tool.name}`,
      inputSchema: {
        type: "object",
        properties: normalizeProperties(tool.inputSchema.properties),
        required: tool.inputSchema.required || [],
      },
    }));
  }

  async close(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this._ready = false;
      this._tools = null;
      this.client = null;
      this.transport = null;
    }
  }
}

export const outlineMcpClient = new OutlineMcpClient();
