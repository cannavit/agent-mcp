import { executeRunMonitoring } from "../../modules/trading/runMonitoring.js";
import type { MCPTool } from "./types.js";

export const forceCloseOrderTool: MCPTool = {
  name: "forceCloseOrder",
  description: `[MCP] Force-close an open position immediately, regardless of stop-loss or take-profit conditions. Returns the close result including final P&L, close price, and reason. USE when user wants to force exit a trade, emergency close, or manually override the monitoring system.`,
  inputSchema: {
    type: "object",
    properties: {
      positionId: {
        type: "string",
        description: "Position ID to force close",
      },
      tradeDate: {
        type: "string",
        description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — if omitted, backend uses current time.",
      },
    },
    required: ["positionId"],
  },
  tags: ["orders", "close", "force", "emergency", "trading"],
  requiresPortfolio: false,
  handler: async (input, context) => {
    const positionId = input.positionId as string;
    const tradeDate = input.tradeDate as string | undefined;

    if (!positionId) throw new Error("positionId es requerido para forceCloseOrder");

    return executeRunMonitoring({ positionId, tradeDate, forceClose: true }, context?.authToken);
  },
};

export const forceCloseOrderDefinition = {
  name: forceCloseOrderTool.name,
  description: forceCloseOrderTool.description,
  inputSchema: forceCloseOrderTool.inputSchema,
};
