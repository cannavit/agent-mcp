import { executeSaveSignalAnalysis } from "../../modules/trading/signalAnalysis.js";
import type { MCPTool } from "./types.js";

export const saveSignalAnalysisTool: MCPTool = {
  name: "saveSignalAnalysis",
  description: `[MCP] Save the agent's analysis result for a trading signal. Records the model, confidence, justification, and suggestion (OPEN_ORDER / SKIP). The analysis is appended to the signal's history, preserving all previous agent evaluations. USE after evaluating a signal with market data and news to persist the agent's decision.`,
  inputSchema: {
    type: "object",
    properties: {
      orderId: {
        type: "string",
        description: "Signal/order ID being analyzed (from getSignalPool results)",
      },
      suggestion: {
        type: "string",
        enum: ["OPEN_ORDER", "SKIP"],
        description: 'Agent suggestion: "OPEN_ORDER" = recommend opening a position, "SKIP" = recommend discarding the signal',
      },
      confidence: {
        type: "number",
        description: "Agent confidence score 0-1 (e.g. 0.85 for 85% confident)",
        minimum: 0,
        maximum: 1,
      },
      justification: {
        type: "string",
        description: "Detailed reasoning for the suggestion — cite specific market data, news, and technical indicators",
      },
      model: {
        type: "string",
        description: "Model used for the analysis (default: minimax/minimax-m2.5)",
      },
    },
    required: ["orderId", "suggestion", "confidence", "justification"],
  },
  tags: ["signals", "agent", "analysis"],
  requiresPortfolio: false,
  handler: async (input, context) => {
    const orderId = input.orderId as string;
    const suggestion = input.suggestion as string;
    const confidence = input.confidence as number;
    const justification = input.justification as string;

    if (!orderId) throw new Error("orderId is required for saveSignalAnalysis");
    if (!suggestion) throw new Error("suggestion (OPEN_ORDER or SKIP) is required for saveSignalAnalysis");
    if (confidence == null) throw new Error("confidence is required for saveSignalAnalysis");
    if (!justification) throw new Error("justification is required for saveSignalAnalysis");

    return executeSaveSignalAnalysis({
      orderId,
      suggestion: suggestion as "OPEN_ORDER" | "SKIP",
      confidence,
      justification,
      model: input.model as string | undefined,
      portfolioId: context?.portfolioId,
    }, context?.authToken);
  },
};

export const saveSignalAnalysisDefinition = {
  name: saveSignalAnalysisTool.name,
  description: saveSignalAnalysisTool.description,
  inputSchema: saveSignalAnalysisTool.inputSchema,
};
