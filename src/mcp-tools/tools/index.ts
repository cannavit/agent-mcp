import { getPortfolioContextTool, getPortfolioContextDefinition } from "./portfolio.js";
import { reportAgentActionsTool, reportAgentActionsDefinition } from "./agentAction.js";
import { getOrdersTool, getOrdersDefinition } from "./orders.js";
import { getMarketDataTool, getMarketDataDefinition } from "./marketData.js";
import { searchInternetSymbolsNewsTool, searchInternetSymbolsNewsDefinition } from "./marketDataNews.js";
import { getSignalPoolTool, getSignalPoolDefinition } from "./signalPool.js";
import { getOrderUserTool, getOrderUserDefinition } from "./orderUser.js";
import { runMonitoringTool, runMonitoringDefinition } from "./runMonitoring.js";
import { forceCloseOrderTool, forceCloseOrderDefinition } from "./forceCloseOrder.js";
import { openOrderTool, openOrderDefinition } from "./openOrder.js";
import { markSignalUserTool, markSignalUserDefinition } from "./signalMark.js";
import { saveSignalAnalysisTool, saveSignalAnalysisDefinition } from "./signalAnalysis.js";
import { executeDecisionCycleTool, executeDecisionCycleDefinition } from "./decisionCycle.js";
import { runRebalancingTool, runRebalancingDefinition } from "./runRebalancing.js";

import { apiLog } from "../../services/logger.js";
import type { MCPTool, MCPToolDefinition, MCPToolRegistry } from "./types.js";

export const mcpToolRegistry: MCPToolRegistry = {
  getPortfolioContext: getPortfolioContextTool,
  reportAgentActions: reportAgentActionsTool,
  getOrders: getOrdersTool,
  getMarketData: getMarketDataTool,
  searchInternetSymbolsNews: searchInternetSymbolsNewsTool,
  getSignalPool: getSignalPoolTool,
  getOrder: getOrderUserTool,
  markSignalUser: markSignalUserTool,
  saveSignalAnalysis: saveSignalAnalysisTool,
  openOrder: openOrderTool,
  runMonitoring: runMonitoringTool,
  forceCloseOrder: forceCloseOrderTool,
  executeDecisionCycle: executeDecisionCycleTool,
  runRebalancing: runRebalancingTool,
};

export function getAllToolDefinitions(): MCPToolDefinition[] {
  return [
    getPortfolioContextDefinition,
    reportAgentActionsDefinition,
    getOrdersDefinition,
    getMarketDataDefinition,
    searchInternetSymbolsNewsDefinition,
    getSignalPoolDefinition,
    getOrderUserDefinition,
    markSignalUserDefinition,
    saveSignalAnalysisDefinition,
    openOrderDefinition,
    runMonitoringDefinition,
    forceCloseOrderDefinition,
    executeDecisionCycleDefinition,
    runRebalancingDefinition,
  ];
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
  portfolio: { name: "Portfolio", description: "Tools to query portfolio information", tools: ["reportAgentActions", "getPortfolioContext", "getOrders"] },
  market: { name: "Market", description: "Tools to query market data and news", tools: ["getMarketData", "searchInternetSymbolsNews"] },
  signals: { name: "Signals", description: "Tools to query, analyze and mark trading signals", tools: ["getSignalPool", "markSignalUser", "saveSignalAnalysis"] },
  orders: { name: "Orders", description: "Tools to query and manage individual orders", tools: ["getOrder", "openOrder", "runMonitoring", "forceCloseOrder"] },
  autonomous: { name: "Autonomous", description: "Tools for autonomous portfolio management", tools: ["executeDecisionCycle", "runRebalancing"] },
};

export {
  getPortfolioContextTool,
  getPortfolioContextDefinition,
  reportAgentActionsTool,
  reportAgentActionsDefinition,
  getOrdersTool,
  getOrdersDefinition,
  getMarketDataTool,
  getMarketDataDefinition,
  searchInternetSymbolsNewsTool,
  searchInternetSymbolsNewsDefinition,
  getSignalPoolTool,
  getSignalPoolDefinition,
  getOrderUserTool,
  getOrderUserDefinition,
  markSignalUserTool,
  markSignalUserDefinition,
  saveSignalAnalysisTool,
  saveSignalAnalysisDefinition,
  openOrderTool,
  openOrderDefinition,
  runMonitoringTool,
  runMonitoringDefinition,
  forceCloseOrderTool,
  forceCloseOrderDefinition,
  executeDecisionCycleTool,
  executeDecisionCycleDefinition,
  runRebalancingTool,
  runRebalancingDefinition,
};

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
