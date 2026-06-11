import { executeMarkSignal } from "../../modules/trading/signalMark.js";
import type { MCPTool } from "./types.js";

export const markSignalUserTool: MCPTool = {
  name: "markSignalUser",
  description: "[MCP] Manually mark a trading signal as open_order (good opportunity) or skip (discard). This is a user-driven action — it records the user's decision directly without agent analysis data. USE when the user explicitly decides to mark a signal as good or skip.",
  inputSchema: {
    type: "object",
    properties: {
      orderId: {
        type: "string",
        description: "Signal/order ID to mark (from getSignalPool results)",
      },
      mark: {
        type: "string",
        enum: ["open_order", "skip"],
        description: 'User decision: "open_order" = good opportunity, mark to open; "skip" = discard the signal',
      },
    },
    required: ["orderId", "mark"],
  },
  tags: ["signals", "user", "manual"],
  requiresPortfolio: false,
  handler: async (input, context) => {
    const orderId = input.orderId as string;
    const mark = input.mark as string;
    if (!orderId) throw new Error("orderId is required for markSignalUser");
    if (!mark) throw new Error("mark (open_order or skip) is required for markSignalUser");
    return executeMarkSignal({ orderId, mark: mark as "open_order" | "skip" }, context?.authToken);
  },
};

export const markSignalUserDefinition = {
  name: markSignalUserTool.name,
  description: markSignalUserTool.description,
  inputSchema: markSignalUserTool.inputSchema,
};
