import { executeGetSignalPool } from "../../modules/trading/signalPool.js";
import type { MCPTool } from "./types.js";

export const getSignalPoolTool: MCPTool = {
  name: "getSignalPool",
  description: "[MCP] Gets trading signal pool from all configured bots. USE when user asks about trading signals, investment opportunities, or bot activity.",
  inputSchema: {
    type: "object",
    properties: {
      tradeDate: {
        type: "string",
        description: "Trade date in ISO 8601 format (YYYY-MM-DD)",
      },
      stages: {
        type: "string",
        description: 'Bot environment: "production" (default), "staging", or "development"',
      },
      marks: {
        type: "string",
        description: 'Brand type filter. Default "bot"',
      },
      limit: {
        type: "number",
        description: "Maximum signals to return. Default 10",
      },
      page: {
        type: "number",
        description: "Page number",
      },
    },
    required: [],
  },
  tags: ["signals", "bots", "opportunities", "trading"],
  requiresPortfolio: false,
  streaming: {
    resultSummaryMaxLength: 280,
    summaryStrategy: "top-5",
  },
  handler: async (input, context) => {
    const tradeDate = (input.tradeDate as string) || context?.tradeDate || new Date().toISOString();

    return executeGetSignalPool({
      tradeDate,
      stages: input.stages as string | undefined,
      marks: input.marks as string | undefined,
      limit: input.limit as number | undefined,
      page: input.page as number | undefined,
    }, context?.authToken);
  },
};

export const getSignalPoolDefinition = {
  name: getSignalPoolTool.name,
  description: getSignalPoolTool.description,
  inputSchema: getSignalPoolTool.inputSchema,
};
