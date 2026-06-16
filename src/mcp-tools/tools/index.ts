import { customKnowledgeBaseTool, customKnowledgeBaseDefinition } from "./customKnowledgeBase.js";
import {
  gitHubSearchIssuesTool,
  gitHubIssueDetailsTool,
  gitHubIssueCommentsTool,
  gitHubLatestOpenIssuesTool,
  gitHubFindResolvedIssuesTool,
  gitHubToolDefinitions,
} from "./github.js";
import {
  outlineSearchTool,
  outlineGetDocumentTool,
  outlineCreateDocumentTool,
  outlineUpdateDocumentTool,
  outlineListCollectionsTool,
  outlineListDocumentsTool,
  getOutlineDefinitions,
  getOutlineToolNames,
  getDynamicOutlineTools,
} from "./outline.js";

import { apiLog } from "../../services/logger.js";
import type { MCPTool, MCPToolDefinition, MCPToolRegistry } from "./types.js";

const staticRegistry: MCPToolRegistry = {
  customKnowledgeBase: customKnowledgeBaseTool,
  gitHubSearchIssues: gitHubSearchIssuesTool,
  gitHubIssueDetails: gitHubIssueDetailsTool,
  gitHubIssueComments: gitHubIssueCommentsTool,
  gitHubLatestOpenIssues: gitHubLatestOpenIssuesTool,
  gitHubFindResolvedIssues: gitHubFindResolvedIssuesTool,
  outlineSearch: outlineSearchTool,
  outlineGetDocument: outlineGetDocumentTool,
  outlineCreateDocument: outlineCreateDocumentTool,
  outlineUpdateDocument: outlineUpdateDocumentTool,
  outlineListCollections: outlineListCollectionsTool,
  outlineListDocuments: outlineListDocumentsTool,
};

function getFullRegistry(): MCPToolRegistry {
  const dynamic = getDynamicOutlineTools();
  if (dynamic.length > 0) {
    const { outlineSearch, outlineGetDocument, outlineCreateDocument, outlineUpdateDocument, outlineListCollections, outlineListDocuments, ...rest } = staticRegistry;
    return {
      ...rest,
      ...Object.fromEntries(dynamic.map((t) => [t.name, t])),
    };
  }
  return staticRegistry;
}

export function getAllToolDefinitions(): MCPToolDefinition[] {
  return [customKnowledgeBaseDefinition, ...gitHubToolDefinitions, ...getOutlineDefinitions()];
}

export function getToolDefinition(name: string): MCPToolDefinition | undefined {
  const registry = getFullRegistry();
  const tool = registry[name];
  if (!tool) return undefined;
  return { name: tool.name, description: tool.description, inputSchema: tool.inputSchema };
}

export function getTool(name: string): MCPTool | undefined {
  return getFullRegistry()[name];
}

export async function executeMCPTool(
  toolName: string,
  input: Record<string, unknown>,
  context?: { portfolioId?: string; tradeDate?: string; authToken?: string },
): Promise<unknown> {
  const registry = getFullRegistry();
  const tool = registry[toolName];
  if (!tool) {
    throw new Error(`Tool not found: ${toolName}. Available: ${Object.keys(registry).join(", ")}`);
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

function getOutlineCategoryTools(): string[] {
  return getOutlineToolNames();
}

export const toolCategories = {
  knowledge: { name: "Knowledge", description: "Knowledge base search tool", tools: ["customKnowledgeBase"] },
  github: {
    name: "GitHub Issues",
    description: "Search and explore GitHub issues, discussions, and resolved solutions",
    tools: ["gitHubSearchIssues", "gitHubIssueDetails", "gitHubIssueComments", "gitHubLatestOpenIssues", "gitHubFindResolvedIssues"],
  },
  outline: {
    name: "Outline Wiki",
    description: "Read, search, create, and update documentation in Outline wiki",
    get tools(): string[] {
      return getOutlineCategoryTools();
    },
  },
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
