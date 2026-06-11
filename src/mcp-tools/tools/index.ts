import { customKnowledgeBaseTool, customKnowledgeBaseDefinition } from "./customKnowledgeBase.js";

import { apiLog } from "../../services/logger.js";
import type { MCPTool, MCPToolDefinition, MCPToolRegistry } from "./types.js";

export const mcpToolRegistry: MCPToolRegistry = {
  customKnowledgeBase: customKnowledgeBaseTool,
};

export function getAllToolDefinitions(): MCPToolDefinition[] {
  return [customKnowledgeBaseDefinition];
}

export function getToolDefinition(name: string): MCPToolDefinition | undefined {
  const tool = mcpToolRegistry[name];
  if (!tool) return undefined;
  return { name: tool.name, description: tool.description, inputSchema: tool.inputSchema };
}

export function getTool(name: string): MCPTool | undefined {
  return mcpToolRegistry[name];
}

export async function executeMCPTool(
  toolName: string,
  input: Record<string, unknown>,
  context?: { portfolioId?: string; tradeDate?: string; authToken?: string },
): Promise<unknown> {
  const tool = mcpToolRegistry[toolName];
  if (!tool) {
    throw new Error(`Tool not found: ${toolName}. Available: ${Object.keys(mcpToolRegistry).join(", ")}`);
  }
  if (!tool.handler) {
    throw new Error(`Tool ${toolName} has no handler defined`);
  }
  apiLog("MCP", `CALL ${toolName} ${JSON.stringify(input)}`);
  try {
    const result = await tool.handler(input, context);
    apiLog("MCP", `OK ${toolName}`);
    return result;
  } catch (err: any) {
    apiLog("MCP", `FAIL ${toolName} — ${err.message}`);
    throw err;
  }
}

export const toolCategories = {
  knowledge: { name: "Knowledge", description: "Knowledge base search tool", tools: ["customKnowledgeBase"] },
};

export { customKnowledgeBaseTool, customKnowledgeBaseDefinition };

export type { MCPTool, MCPToolDefinition, MCPToolInputSchema, MCPToolResult } from "./types.js";

export function getToolsAsOpenAIFormat(): Array<{
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}> {
  return getAllToolDefinitions().map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema as unknown as Record<string, unknown>,
    },
  }));
}
