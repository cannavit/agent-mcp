export type SummaryStrategy =
  | "key-metrics"
  | "concise"
  | "table-summary"
  | "top-5"
  | "key-indicators";

export interface ToolStreamingConfig {
  resultSummaryMaxLength: number;
  summaryStrategy: SummaryStrategy;
}

export interface MCPToolInputSchema {
  type: "object";
  properties: Record<string, {
    type: string;
    description: string;
    enum?: string[];
    minimum?: number;
    maximum?: number;
    items?: Record<string, unknown>;
    default?: unknown;
  }>;
  required?: string[];
}

export interface MCPToolDefinition {
  name: string;
  description: string;
  inputSchema: MCPToolInputSchema;
  examples?: Array<{
    name: string;
    description: string;
    input: Record<string, unknown>;
  }>;
}

export interface MCPToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
}

export type MCPToolHandler = (
  input: Record<string, unknown>,
  context?: { portfolioId?: string; tradeDate?: string; authToken?: string },
) => Promise<unknown>;

export interface MCPTool extends MCPToolDefinition {
  handler: MCPToolHandler;
  tags?: string[];
  requiresPortfolio?: boolean;
  streaming?: ToolStreamingConfig;
}

export interface MCPToolRegistry {
  [key: string]: MCPTool;
}
