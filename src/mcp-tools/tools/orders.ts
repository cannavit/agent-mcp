import { executeGetOrders } from "../../modules/trading/orders.js";
import type { MCPTool } from "./types.js";

export const getOrdersTool: MCPTool = {
  name: "getOrders",
  description: `[MCP] Gets portfolio orders (open and/or closed) with pagination and summary. USE when user asks about orders, trade history, open or closed positions.`,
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
      state: {
        type: "string",
        enum: ["open", "close", "open,close"],
        description: 'Order state filter: "open", "close", or "open,close" (default: open,close)',
      },
      symbol: {
        type: "string",
        description: "Stock symbol to filter (optional)",
      },
      mark: {
        type: "string",
        description: "Mark type for filtering: 'user' (user orders, default) or 'bot' (bot orders)",
      },
    },
    required: ["portfolioId"],
  },
  tags: ["orders", "history", "trades", "positions"],
  requiresPortfolio: true,
  streaming: {
    resultSummaryMaxLength: 200,
    summaryStrategy: "concise",
  },
  handler: async (input, context) => {
    const portfolioId = (input.portfolioId as string) || context?.portfolioId;
    const tradeDate = (input.tradeDate as string) || context?.tradeDate;

    if (!portfolioId) throw new Error("portfolioId es requerido para getOrders");

    return executeGetOrders({
      portfolioId,
      tradeDate,
      state: input.state as string | undefined,
      symbol: input.symbol as string | undefined,
      mark: input.mark as string | undefined,
    }, context?.authToken);
  },
};

export const getOrdersDefinition = {
  name: getOrdersTool.name,
  description: getOrdersTool.description,
  inputSchema: getOrdersTool.inputSchema,
};
