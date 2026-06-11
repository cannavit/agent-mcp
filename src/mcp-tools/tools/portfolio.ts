import { getPortfolioContextForAgent } from "../../modules/trading/portfolio.js";
import type { MCPTool } from "./types.js";

export const getPortfolioContextTool: MCPTool = {
  name: "getPortfolioContext",
  description: "[MCP] Gets the complete portfolio context: open positions, balance, trading history and bot signals. USE when user asks about portfolio, positions, balance or capital.",
  inputSchema: {
    type: "object",
    properties: {
      portfolioId: {
        type: "string",
        description: "Unique portfolio ID to query",
      },
      tradeDate: {
        type: "string",
        description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — if omitted, backend uses current time.",
      },
      limitLatestOrders: {
        type: "number",
        description: "Number of latest orders to include (default: 15)",
      },
    },
    required: ["portfolioId"],
  },
  tags: ["portfolio", "positions", "balance", "risk"],
  requiresPortfolio: true,
  streaming: {
    resultSummaryMaxLength: 320,
    summaryStrategy: "key-metrics",
  },
  handler: async (input, context) => {
    const portfolioId = (input.portfolioId as string) || context?.portfolioId;
    const tradeDate = (input.tradeDate as string) || context?.tradeDate;
    const limitLatestOrders = (input.limitLatestOrders as number) ?? 15;

    if (!portfolioId) {
      throw new Error("portfolioId es requerido para getPortfolioContext");
    }

    return getPortfolioContextForAgent({ portfolioId, tradeDate, limitLatestOrders }, context?.authToken);
  },
};

export const getPortfolioContextDefinition = {
  name: getPortfolioContextTool.name,
  description: getPortfolioContextTool.description,
  inputSchema: getPortfolioContextTool.inputSchema,
};
