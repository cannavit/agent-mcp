import { executeSearchNews } from "../../modules/trading/marketDataNews.js";
import type { MCPTool } from "./types.js";

export const searchInternetSymbolsNewsTool: MCPTool = {
  name: "searchInternetSymbolsNews",
  description: "[MCP] Search internet news for stock symbols. Fetches latest financial news, analyst reports, and market-moving events from benzinga and other financial news sources for one or multiple symbols. USE when user asks about news, recent events, analyst ratings, market sentiment or catalysts for specific stocks.",
  inputSchema: {
    type: "object",
    properties: {
      symbols: {
        type: "string",
        description: "Stock symbol(s) as comma-separated string, e.g. 'TNA,META' or 'AAPL' for a single symbol",
      },
      tradeDate: {
        type: "string",
        description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — if omitted, backend uses current time.",
      },
      daysAgo: {
        type: "number",
        description: "Number of days to look back for news (default: 2)",
      },
    },
    required: ["symbols"],
  },
  tags: ["market", "news", "sentiment", "research"],
  requiresPortfolio: false,
  streaming: {
    resultSummaryMaxLength: 320,
    summaryStrategy: "key-metrics",
  },
  handler: async (input, context) => {
    const symbols = input.symbols as string;
    const tradeDate = (input.tradeDate as string) || context?.tradeDate;

    if (!symbols) throw new Error("symbols es requerido para searchInternetSymbolsNews");

    return executeSearchNews({
      symbols,
      tradeDate,
      daysAgo: input.daysAgo as number | undefined,
    }, context?.authToken);
  },
};

export const searchInternetSymbolsNewsDefinition = {
  name: searchInternetSymbolsNewsTool.name,
  description: searchInternetSymbolsNewsTool.description,
  inputSchema: searchInternetSymbolsNewsTool.inputSchema,
};
