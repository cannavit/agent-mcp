import { executeGetMarketData } from "../../modules/trading/marketData.js";
import type { MCPTool } from "./types.js";

export const getMarketDataTool: MCPTool = {
  name: "getMarketData",
  description: "[MCP] Market data prices, volatility, rsi and momentumn for sigle symbol. USE when user asks about prices, charts, trends or market data.",
  inputSchema: {
    type: "object",
    properties: {
      symbol: {
        type: "string",
        description: "Stock or asset symbol (e.g., AAPL, TSLA)",
      },
      tradeDate: {
        type: "string",
        description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — if omitted, backend uses current time.",
      },
      limitDay: {
        type: "number",
        description: "Number of days to go back (default: 20)",
      },
      limitHour: {
        type: "number",
        description: "Number of hours to go back (default: 30)",
      },
    },
    required: ["symbol"],
  },
  tags: ["market", "price", "chart", "technical"],
  requiresPortfolio: false,
  streaming: {
    resultSummaryMaxLength: 180,
    summaryStrategy: "key-indicators",
  },
  handler: async (input, context) => {
    const symbol = input.symbol as string;
    const tradeDate = (input.tradeDate as string) || context?.tradeDate;

    if (!symbol) throw new Error("symbol es requerido para getMarketData");

    return executeGetMarketData({
      symbol,
      tradeDate,
      limitDay: input.limitDay as number | undefined,
      limitHour: input.limitHour as number | undefined,
    }, context?.authToken);
  },
};

export const getMarketDataDefinition = {
  name: getMarketDataTool.name,
  description: getMarketDataTool.description,
  inputSchema: getMarketDataTool.inputSchema,
};
