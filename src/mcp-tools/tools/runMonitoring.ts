import { executeRunMonitoring } from "../../modules/trading/runMonitoring.js";
import type { MCPTool } from "./types.js";

export const runMonitoringTool: MCPTool = {
  name: "runMonitoring",
  description: `[MCP] Run monitoring on a position: evaluates market conditions against stop-loss and take-profit levels, auto-closes the position if SL or TP is touched. Returns monitoring results including profit history, latest market data, and which positions remain open or were closed. USE when user wants to check or trigger monitoring on a specific position.`,
  inputSchema: {
    type: "object",
    properties: {
      positionId: {
        type: "string",
        description: "Position ID to monitor",
      },
      tradeDate: {
        type: "string",
        description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — if omitted, backend uses current time.",
      },
    },
    required: ["positionId"],
  },
  tags: ["monitoring", "position", "sl", "tp", "risk"],
  requiresPortfolio: false,
  handler: async (input, context) => {
    const positionId = input.positionId as string;
    const tradeDate = input.tradeDate as string | undefined;

    if (!positionId) throw new Error("positionId es requerido para runMonitoring");

    return executeRunMonitoring({ positionId, tradeDate }, context?.authToken);
  },
};

export const runMonitoringDefinition = {
  name: runMonitoringTool.name,
  description: runMonitoringTool.description,
  inputSchema: runMonitoringTool.inputSchema,
};
