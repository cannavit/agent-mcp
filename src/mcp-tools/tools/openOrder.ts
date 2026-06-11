import { executeOpenOrder } from "../../modules/trading/openOrder.js";
import type { MCPTool } from "./types.js";

export const openOrderTool: MCPTool = {
  name: "openOrder",
  description: "[MCP] Open a follower order for a trading signal. Allocates capital to open a position based on a signal from the pool. USE when the user decides to act on a signal and wants to open a position.",
  inputSchema: {
    type: "object",
    properties: {
      portfolioId: {
        type: "string",
        description: "Portfolio ID to open the order under",
      },
      orderId: {
        type: "string",
        description: "Signal order ID from getSignalPool results (the bot signal _id you want to follow)",
      },
      capital: {
        type: "number",
        description: "Capital amount to invest in the position",
      },
      tradeDate: {
        type: "string",
        description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional.",
      },
    },
    required: ["portfolioId", "orderId", "capital"],
  },
  tags: ["orders", "trading", "execution"],
  requiresPortfolio: true,
  handler: async (input, context) => {
    const portfolioId = input.portfolioId as string;
    const orderId = input.orderId as string;
    const capital = input.capital as number;

    if (!portfolioId) throw new Error("portfolioId es requerido para openOrder");
    if (!orderId) throw new Error("orderId es requerido para openOrder");
    if (!capital || capital <= 0) throw new Error("capital debe ser un número positivo para openOrder");

    return executeOpenOrder({
      portfolioId,
      orderId,
      capital,
      mark: 'user',
      tradeDate: input.tradeDate as string | undefined,
    }, context?.authToken);
  },
};

export const openOrderDefinition = {
  name: openOrderTool.name,
  description: openOrderTool.description,
  inputSchema: openOrderTool.inputSchema,
};
