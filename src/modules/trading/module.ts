import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { Module } from "../base.js";
import { getPortfolioContextForAgent } from "./portfolio.js";
import { executeGetOrders } from "./orders.js";
import { executeGetMarketData } from "./marketData.js";
import { executeSearchNews } from "./marketDataNews.js";
import { executeGetSignalPool } from "./signalPool.js";
import { executeGetOrderUser } from "./orderUser.js";
import { executeRunMonitoring } from "./runMonitoring.js";
import { executeMarkSignal } from "./signalMark.js";
import { executeSaveSignalAnalysis } from "./signalAnalysis.js";
import { executeOpenOrder } from "./openOrder.js";
import { saveAgentActionReport } from "../../memory/agentAction.js";
import { getTredOpsInfo } from "./tredops.js";

export class TradingModule extends Module {
  readonly name = "trading";

  register(server: McpServer): void {
    server.registerTool(
      "reportAgentActions",
      {
        title: "Report Agent Actions",
        description: "Record a complete agent analysis report with portfolio status and an array of ALL actions (one per signal/position evaluated). Call ONCE per analysis cycle.",
        inputSchema: {
          portfolioId: z.string().describe("Portfolio ID"),
          portfolioStatus: z.string().describe("Overall portfolio status summary — capital, positions, P&L, reasoning"),
          actions: z.array(z.object({
            signalId: z.string().describe("Signal ID, symbol, or position identifier"),
            action: z.enum(["KEEP", "BUY", "SELL", "OPEN_LONG", "CLOSE_LONG", "OPEN_SHORT", "CLOSE_SHORT"]).describe("Action for this item"),
            orderId: z.string().optional().describe("Order/signal MongoDB _id (optional)"),
            confidence: z.number().min(0).max(1).describe("Confidence 0-1"),
            capital: z.number().min(0).optional().describe("Capital allocated in USD (optional, default 0)"),
            justification: z.string().describe("Brief justification for this action"),
          })).min(1).describe("Array of actions — one per signal or position evaluated"),
          createdAt: z.string().optional().describe("ISO date string, e.g. 2024-06-19T14:00:00Z. Optional — defaults to now."),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      async (args, extra) => {
        try {
          const doc = await saveAgentActionReport({
            portfolioId: args.portfolioId,
            portfolioStatus: args.portfolioStatus,
            actions: args.actions.map((a: any) => ({
              signalId: a.signalId,
              action: a.action,
              orderId: a.orderId || "",
              confidence: a.confidence,
              capital: a.capital ?? 0,
              justification: a.justification,
            })),
            createdAt: args.createdAt,
          });
          return { content: [{ type: "text" as const, text: JSON.stringify({ success: true, id: doc._id, actionsCount: doc.actions.length }) }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "getPortfolioContext",
      {
        title: "Get Portfolio Context",
        description: "Gets the complete portfolio context: open positions, balance, trading history and bot signals.",
        inputSchema: {
          portfolioId: z.string().describe("Portfolio identifier"),
          tradeDate: z.string().optional().describe("Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — backend uses current time if omitted."),
          limitLatestOrders: z.number().int().optional().default(15).describe("Number of latest orders to include (default: 15)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async ({ portfolioId, tradeDate, limitLatestOrders }, extra) => {
        try {
          const token = (extra?.authInfo as any)?.rawToken;
          const result = await getPortfolioContextForAgent({ portfolioId, tradeDate, limitLatestOrders }, token);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "getOrders",
      {
        title: "Get Orders",
        description: "Get portfolio orders (open and/or closed) for a specific trade date. Supports mark filtering (user/bot).",
        inputSchema: {
          portfolioId: z.string().describe("Portfolio identifier"),
          tradeDate: z.string().optional().describe("Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — if omitted, backend uses current time."),
          state: z.enum(["open", "close", "open,close"]).optional().describe("Order state filter (default: open,close)"),
          symbol: z.string().optional().describe("Filter by stock symbol"),
          mark: z.string().optional().describe("Mark type: 'user' (default) or 'bot'"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async (args, extra) => {
        try {
          const token = (extra?.authInfo as any)?.rawToken;
          const portfolioId = (args.portfolioId as string) || (extra?.authInfo as any)?.portfolioId;
          const result = await executeGetOrders({ ...args, portfolioId, mark: args.mark || "user" }, token);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "getMarketData",
      {
        title: "Symbol Market Data",
        description: "Market data prices, volatility, rsi and momentumn for sigle symbol",
        inputSchema: {
          symbol: z.string().describe("Stock or asset symbol"),
          tradeDate: z.string().optional().describe("Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — if omitted, backend uses current time."),
          limitDay: z.number().int().optional().describe("Number of days to fetch (default: 20)"),
          limitHour: z.number().int().optional().describe("Number of hours to fetch (default: 30)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async (args, extra) => {
        try {
          const token = (extra?.authInfo as any)?.rawToken;
          const result = await executeGetMarketData(args, token);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "searchInternetSymbolsNews",
      {
        title: "Search Internet Symbols News",
        description: "Search internet news for stock symbols. Fetches latest financial news, analyst reports, and market-moving events from benzinga and other financial news sources for one or multiple symbols.",
        inputSchema: {
          symbols: z.string().describe("Stock symbol(s) as comma-separated string, e.g. 'TNA,META' or 'AAPL' for a single symbol"),
          tradeDate: z.string().optional().describe("Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — if omitted, backend uses current time."),
          daysAgo: z.number().int().optional().describe("Number of days to look back for news (default: 2)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async (args, extra) => {
        try {
          const token = (extra?.authInfo as any)?.rawToken;
          const result = await executeSearchNews(args, token);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "getSignalPool",
      {
        title: "Get Signal Pool",
        description: "Trading signals issued by bots, signal pool. Useful for finding investment opportunities.",
        inputSchema: {
          tradeDate: z.string().optional().describe("Trade date in ISO 8601 format"),
          stages: z.string().optional().describe("Stage filter (default: production)"),
          marks: z.string().optional().describe("Marks filter (default: bot)"),
          limit: z.number().int().optional().describe("Maximum signals to return (default: 10)"),
          page: z.number().int().optional().describe("Page number (default: 1)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async (args, extra) => {
        try {
          const token = (extra?.authInfo as any)?.rawToken;
          const result = await executeGetSignalPool(args, token);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "getOrder",
      {
        title: "Get Order",
        description: "Get order info, status, monitoring details, stop lost and market status",
        inputSchema: {
          orderId: z.string().describe("Order ID to query"),
          mark: z.enum(["bot", "user", "performanceTest"]).optional().describe('Order origin: "bot" for bot signals, "user" for user orders (default), "performanceTest" for performance test orders'),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async (args, extra) => {
        try {
          const token = (extra?.authInfo as any)?.rawToken;
          const result = await executeGetOrderUser({ ...args, mark: args.mark || "user" }, token);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "runMonitoring",
      {
        title: "Run Monitoring",
        description: "Monitoring a order, check market condition if touch the stop lost or take profit is automatic closed",
        inputSchema: {
          positionId: z.string().describe("Position ID to monitor"),
          tradeDate: z.string().optional().describe("Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — if omitted, backend uses current time."),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async (args, extra) => {
        try {
          const token = (extra?.authInfo as any)?.rawToken;
          const result = await executeRunMonitoring(args, token);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "forceCloseOrder",
      {
        title: "Force Close Order",
        description: "Force close an open position immediately, overriding stop-loss/take-profit conditions.",
        inputSchema: {
          positionId: z.string().describe("Position ID to force close"),
          tradeDate: z.string().optional().describe("Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — if omitted, backend uses current time."),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      },
      async (args, extra) => {
        try {
          const token = (extra?.authInfo as any)?.rawToken;
          const result = await executeRunMonitoring({ ...args, forceClose: true }, token);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "markSignalUser",
      {
        title: "Classify Singal for User frontend",
        description: "Mark/Classify a trading signal as open_order (good) or skip (discard). User-driven action without agent analysis data. If is market skip is removed the singal form user UI",
        inputSchema: {
          orderId: z.string().describe("Signal/order ID to mark (from getSignalPool results)"),
          mark: z.enum(["open_order", "skip"]).describe('User decision: "open_order" = good opportunity, "skip" = discard'),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      async (args, extra) => {
        try {
          const token = (extra?.authInfo as any)?.rawToken;
          const result = await executeMarkSignal(args, token);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "saveSignalAnalysis",
      {
        title: "Save Signal Analysis",
        description: "Save the agent's analysis result for a trading signal. Records model, confidence, justification, and suggestion (OPEN_ORDER / SKIP). Appended to the signal's history preserving all previous evaluations.",
        inputSchema: {
          orderId: z.string().describe("Signal/order ID being analyzed (from getSignalPool results)"),
          suggestion: z.enum(["OPEN_ORDER", "SKIP"]).describe('Agent suggestion: "OPEN_ORDER" = recommend opening, "SKIP" = recommend discarding'),
          confidence: z.number().min(0).max(1).describe("Agent confidence score 0-1"),
          justification: z.string().describe("Detailed reasoning for the suggestion — cite market data, news, indicators"),
          model: z.string().optional().describe("Model used for the analysis (default: minimax/minimax-m2.5)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      async (args, extra) => {
        try {
          const token = (extra?.authInfo as any)?.rawToken;
          const portfolioId = (extra?.authInfo as any)?.portfolioId || "";
          const result = await executeSaveSignalAnalysis({ ...args, portfolioId }, token);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "openOrder",
      {
        title: "Open Order",
        description: "Open a follower order for a trading signal. Allocates capital to open a position based on a signal ID from the pool.",
        inputSchema: {
          portfolioId: z.string().describe("Portfolio ID to open the order under"),
          orderId: z.string().describe("Signal order ID from getSignalPool results (the bot signal _id to follow)"),
          capital: z.number().positive().describe("Capital amount to invest in the position"),
          mark: z.string().optional().describe("Mark type: 'bot' (following bot signal, default) or 'user' (user-initiated)"),
          tradeDate: z.string().optional().describe("Trade date in ISO 8601 format. Optional."),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      async (args, extra) => {
        try {
          const token = (extra?.authInfo as any)?.rawToken;
          const result = await executeOpenOrder(args, token);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "getTredOpsInfo",
      {
        title: "Get TredOps Info",
        description: "Get information about the TredOps trading platform, including sandbox features, portfolio management with AI, and general platform info.",
        inputSchema: {
          topic: z.string().optional().describe("Optional topic: sandbox, portfolio management, trading, ai, general"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async ({ topic }) => {
        try {
          const result = getTredOpsInfo(topic);
          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );
  }

  listTools() {
    return [
      {
        name: "reportAgentActions",
        description: "Record complete agent report with portfolioStatus + actions[] array",
        inputSchema: {
          type: "object",
          properties: {
            portfolioId: { type: "string", description: "Portfolio ID" },
            portfolioStatus: { type: "string", description: "Portfolio status summary" },
            actions: {
              type: "array",
              description: "Array of actions",
              items: {
                type: "object",
                properties: {
                  signalId: { type: "string", description: "Signal/symbol identifier" },
                  action: { type: "string", enum: ["KEEP", "BUY", "SELL", "OPEN_LONG", "CLOSE_LONG", "OPEN_SHORT", "CLOSE_SHORT"], description: "Action" },
                  orderId: { type: "string", description: "Order/signal _id (optional)" },
                  confidence: { type: "number", description: "Confidence 0-1" },
                  capital: { type: "number", description: "Capital allocated (optional)" },
                  justification: { type: "string", description: "Justification" },
                },
                required: ["signalId", "action", "confidence", "justification"],
              },
            },
            createdAt: { type: "string", description: "ISO date string, e.g. 2024-06-19T14:00:00Z (optional)" },
          },
          required: ["portfolioId", "portfolioStatus", "actions"],
        },
      },
      {
        name: "getPortfolioContext",
        description: "Gets the complete portfolio context",
        inputSchema: {
          type: "object",
          properties: {
            portfolioId: { type: "string", description: "Portfolio identifier" },
            tradeDate: { type: "string", description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — backend uses current time if omitted." },
            limitLatestOrders: { type: "integer", description: "Number of latest orders to include (default: 15)" },
          },
          required: ["portfolioId"],
        },
      },
      {
        name: "getOrders",
        description: "Get portfolio orders (open/closed) with mark filtering",
        inputSchema: {
          type: "object",
          properties: {
            portfolioId: { type: "string", description: "Portfolio identifier" },
            tradeDate: { type: "string", description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional." },
            state: { type: "string", enum: ["open", "close", "open,close"], description: "Order state filter (default: open,close)" },
            symbol: { type: "string", description: "Filter by stock symbol" },
            mark: { type: "string", description: "Mark type: 'user' (default) or 'bot'" },
          },
          required: ["portfolioId"],
        },
      },
      {
        name: "getMarketData",
        description: "Market data prices, volatility, rsi and momentumn for sigle symbol",
        inputSchema: {
          type: "object",
          properties: {
            symbol: { type: "string", description: "Stock or asset symbol" },
            tradeDate: { type: "string", description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional — if omitted, backend uses current time." },
            limitDay: { type: "integer", description: "Number of days to fetch (default: 20)" },
            limitHour: { type: "integer", description: "Number of hours to fetch (default: 30)" },
          },
          required: ["symbol"],
        },
      },
      {
        name: "searchInternetSymbolsNews",
        description: "Search internet news for stock symbols",
        inputSchema: {
          type: "object",
          properties: {
            symbols: { type: "string", description: "Stock symbol(s) as comma-separated string, e.g. 'TNA,META'" },
            tradeDate: { type: "string", description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional." },
            daysAgo: { type: "integer", description: "Number of days to look back (default: 2)" },
          },
          required: ["symbols"],
        },
      },
      {
        name: "getSignalPool",
        description: "Get trading signals pool",
        inputSchema: {
          type: "object",
          properties: {
            tradeDate: { type: "string", description: "Trade date in ISO 8601 format" },
            stages: { type: "string", description: "Stage filter (default: production)" },
            marks: { type: "string", description: "Marks filter (default: bot)" },
            limit: { type: "integer", description: "Maximum signals to return (default: 10)" },
            page: { type: "integer", description: "Page number (default: 1)" },
          },
          required: [],
        },
      },
      {
        name: "getOrder",
        description: "Get order info, status, monitoring details, stop lost and market status",
        inputSchema: {
          type: "object",
          properties: {
            orderId: { type: "string", description: "Order ID to query" },
            mark: { type: "string", enum: ["bot", "user", "performanceTest"], description: 'Order origin (default: "user")' },
          },
          required: ["orderId"],
        },
      },
      {
        name: "markSignalUser",
        description: "Manually mark a trading signal as open_order (good) or skip (discard). User-driven action.",
        inputSchema: {
          type: "object",
          properties: {
            orderId: { type: "string", description: "Signal/order ID to mark" },
            mark: { type: "string", enum: ["open_order", "skip"], description: 'User decision: "open_order" or "skip"' },
          },
          required: ["orderId", "mark"],
        },
      },
      {
        name: "saveSignalAnalysis",
        description: "Save the agent's analysis result for a trading signal with model, confidence, justification, and suggestion.",
        inputSchema: {
          type: "object",
          properties: {
            orderId: { type: "string", description: "Signal/order ID being analyzed" },
            suggestion: { type: "string", enum: ["OPEN_ORDER", "SKIP"], description: 'Agent suggestion: "OPEN_ORDER" or "SKIP"' },
            confidence: { type: "number", description: "Agent confidence 0-1" },
            justification: { type: "string", description: "Detailed reasoning" },
            model: { type: "string", description: "Model used (default: minimax/minimax-m2.5)" },
          },
          required: ["orderId", "suggestion", "confidence", "justification"],
        },
      },
      {
        name: "runMonitoring",
        description: "Monitoring a order, check market condition if touch the stop lost or take profit is automatic closed",
        inputSchema: {
          type: "object",
          properties: {
            positionId: { type: "string", description: "Position ID to monitor" },
            tradeDate: { type: "string", description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional." },
          },
          required: ["positionId"],
        },
      },
      {
        name: "forceCloseOrder",
        description: "Force close an open position immediately, overriding stop-loss/take-profit conditions.",
        inputSchema: {
          type: "object",
          properties: {
            positionId: { type: "string", description: "Position ID to force close" },
            tradeDate: { type: "string", description: "Trade date in ISO 8601 format, e.g. 2026-05-22T00:00:00.000Z. Optional." },
          },
          required: ["positionId"],
        },
      },
      {
        name: "openOrder",
        description: "Open a follower order for a trading signal",
        inputSchema: {
          type: "object",
          properties: {
            portfolioId: { type: "string", description: "Portfolio ID" },
            orderId: { type: "string", description: "Signal order ID from getSignalPool (the bot signal _id to follow)" },
            capital: { type: "number", description: "Capital to invest" },
            mark: { type: "string", description: "Mark type: 'bot' (default) or 'user'" },
            tradeDate: { type: "string", description: "Trade date ISO 8601. Optional." },
          },
          required: ["portfolioId", "orderId", "capital"],
        },
      },
      {
        name: "getTredOpsInfo",
        description: "Get TredOps platform info",
        inputSchema: {
          type: "object",
          properties: {
            topic: { type: "string", description: "Optional topic: sandbox, portfolio management, trading, ai, general" },
          },
          required: [],
        },
      },
    ];
  }
}
