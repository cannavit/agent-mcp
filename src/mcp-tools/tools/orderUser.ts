import { executeGetOrderUser } from "../../modules/trading/orderUser.js";
import type { MCPTool } from "./types.js";

export const getOrderUserTool: MCPTool = {
  name: "getOrder",
  description: `[MCP] Get detailed order info: status (open/closed), symbol, type (long/short), strategy, entry/exit prices, P&L, stop-loss/take-profit levels, monitoring history, and force-close reason. USE when user asks about a specific order, its performance, stop loss, or wants to monitor a position.`,
  inputSchema: {
    type: "object",
    properties: {
      orderId: {
        type: "string",
        description: "Order ID to query",
      },
      mark: {
        type: "string",
        enum: ["bot", "user", "performanceTest"],
        description: 'Order origin: "bot" for bot signals, "user" for user orders (default), "performanceTest" for performance test orders',
      },
    },
    required: ["orderId"],
  },
  tags: ["order", "monitoring", "position", "p&l"],
  requiresPortfolio: false,
  streaming: {
    resultSummaryMaxLength: 250,
    summaryStrategy: "key-metrics",
  },
  handler: async (input, context) => {
    const orderId = input.orderId as string;
    const mark = (input.mark as string) || "user";

    if (!orderId) throw new Error("orderId es requerido para getOrder");

    return executeGetOrderUser({ orderId, mark }, context?.authToken);
  },
};

export const getOrderUserDefinition = {
  name: getOrderUserTool.name,
  description: getOrderUserTool.description,
  inputSchema: getOrderUserTool.inputSchema,
};
