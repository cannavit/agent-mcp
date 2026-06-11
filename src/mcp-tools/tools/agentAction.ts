import { saveAgentActionReport } from "../../memory/agentAction.js";
import type { MCPTool } from "./types.js";

export const reportAgentActionsTool: MCPTool = {
  name: "reportAgentActions",
  description: `[MCP] Record a complete agent analysis report for a portfolio. Call ONCE per analysis cycle after evaluating all signals and positions.
Contains a portfolioStatus summary and an array of ALL actions (one per signal/position evaluated). Each action includes signalId, action, confidence, capital allocation, and justification.`,
  inputSchema: {
    type: "object",
    properties: {
      portfolioId: {
        type: "string",
        description: "Portfolio ID",
      },
      portfolioStatus: {
        type: "string",
        description: "Overall portfolio status summary — describe current state, capital, open positions, P&L, and general reasoning",
      },
      actions: {
        type: "array",
        description: "Array of actions — one per signal or position evaluated",
        items: {
          type: "object",
          properties: {
            signalId: {
              type: "string",
              description: "Signal ID, symbol, or position identifier this action refers to",
            },
            action: {
              type: "string",
              enum: ["KEEP", "BUY", "SELL", "OPEN_LONG", "CLOSE_LONG", "OPEN_SHORT", "CLOSE_SHORT"],
              description: "Action for this item: KEEP (hold/no change), BUY, SELL, OPEN_LONG, CLOSE_LONG, OPEN_SHORT, CLOSE_SHORT",
            },
            orderId: {
              type: "string",
              description: "Order or signal MongoDB _id related to this action (optional)",
            },
            confidence: {
              type: "number",
              description: "Confidence score 0-1 (e.g. 0.85)",
            },
            capital: {
              type: "number",
              description: "Capital allocated to this action in USD (optional, default 0)",
            },
            justification: {
              type: "string",
              description: "Brief justification for this specific action",
            },
          },
          required: ["signalId", "action", "confidence", "justification"],
        },
      },
      createdAt: {
        type: "string",
        description: "ISO date string for when the report was generated, e.g. ISODate('2024-06-19T14:00:00Z'). Optional — defaults to now.",
      },
    },
    required: ["portfolioId", "portfolioStatus", "actions"],
  },
  tags: ["portfolio", "actions", "autonomous", "report"],
  requiresPortfolio: true,
  handler: async (input) => {
    const portfolioId = input.portfolioId as string;
    const portfolioStatus = input.portfolioStatus as string;
    const actions = input.actions as any[];

    if (!portfolioId) throw new Error("portfolioId es requerido");
    if (!portfolioStatus) throw new Error("portfolioStatus es requerido");
    if (!actions || !Array.isArray(actions) || actions.length === 0) {
      throw new Error("actions debe ser un array con al menos un item");
    }

    const validActions = ["KEEP", "BUY", "SELL", "SKIP", "OPEN_LONG", "CLOSE_LONG", "OPEN_SHORT", "CLOSE_SHORT"];
    for (const a of actions) {
      if (!a.signalId) throw new Error("Cada action debe tener signalId");
      if (!validActions.includes(a.action)) {
        throw new Error(`action inválida: "${a.action}". Debe ser: ${validActions.join(", ")}`);
      }
      if (a.confidence == null || typeof a.confidence !== "number") {
        throw new Error("Cada action debe tener confidence (number)");
      }
      if (!a.justification) throw new Error("Cada action debe tener justification");
    }

    const doc = await saveAgentActionReport({
      portfolioId,
      portfolioStatus,
      actions: actions.map((a) => ({
        signalId: a.signalId,
        action: a.action,
        orderId: a.orderId || "",
        confidence: a.confidence,
        capital: a.capital ?? 0,
        justification: a.justification,
      })),
      createdAt: input.createdAt as string | undefined,
    });

    return JSON.stringify({
      success: true,
      id: doc._id,
      actionsCount: doc.actions.length,
    });
  },
};

export const reportAgentActionsDefinition = {
  name: reportAgentActionsTool.name,
  description: reportAgentActionsTool.description,
  inputSchema: reportAgentActionsTool.inputSchema,
};
