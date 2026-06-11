import { getPortfolioContextForAgent } from "../../modules/trading/portfolio.js";
import { executeGetOrders } from "../../modules/trading/orders.js";
import { executeGetSignalPool } from "../../modules/trading/signalPool.js";
import { executeGetMarketData } from "../../modules/trading/marketData.js";
import { executeSearchNews } from "../../modules/trading/marketDataNews.js";
import { executeOpenOrder } from "../../modules/trading/openOrder.js";
import { executeRunMonitoring } from "../../modules/trading/runMonitoring.js";
import { executeSaveSignalAnalysis } from "../../modules/trading/signalAnalysis.js";
import { saveAgentActionReport } from "../../memory/agentAction.js";
import {
  parsePoolSignals,
  parseMarketData,
  parsePortfolioSummary,
  classifySignals,
} from "../../modules/trading/decisionEngine.js";
import {
  calculateAllocations,
  calculateRebalancing,
} from "../../modules/trading/riskManager.js";
import type { MCPTool } from "./types.js";

export const executeDecisionCycleTool: MCPTool = {
  name: "executeDecisionCycle",
  description: `[MCP] Execute the complete autonomous portfolio management cycle in ONE call.
Does the following deterministically:
1. Fetches portfolio context + open positions
2. Scans and ranks all trading signals using the Decision Engine (composite score)
3. Fetches market data + news for top-ranked signals
4. Recalculates capital allocation based on risk rules
5. Opens new positions for the best signals
6. Runs monitoring on existing positions (closes stops, takes profits)
7. Calls saveSignalAnalysis for every signal evaluated
8. Calls reportAgentActions once at the end
Returns a structured summary of ALL actions taken.

USE THIS when the user wants full autonomous portfolio management.
LLM should then take the returned summary and format it cleanly for the user.`,
  inputSchema: {
    type: "object",
    properties: {
      portfolioId: {
        type: "string",
        description: "Portfolio ID to manage",
      },
      maxSignals: {
        type: "number",
        description: "Maximum number of signals to evaluate (default: 5)",
      },
      tradeDate: {
        type: "string",
        description: "Trade date in ISO 8601 format (optional, defaults to now)",
      },
    },
    required: ["portfolioId"],
  },
  tags: ["portfolio", "autonomous", "cycle", "management", "execution"],
  requiresPortfolio: true,
  handler: async (input, context) => {
    const portfolioId = (input.portfolioId as string) || context?.portfolioId;
    const maxSignals = (input.maxSignals as number) || 5;
    const tradeDate = (input.tradeDate as string) || context?.tradeDate;
    const authToken = context?.authToken;

    if (!portfolioId) throw new Error("portfolioId is required for executeDecisionCycle");

    const results: {
      portfolioStatus: string;
      availableCapital: number;
      totalCapital: number;
      openPositionsCount: number;
      evaluatedSignals: any[];
      openedOrders: any[];
      monitoredPositions: any[];
      rebalanceActions: any[];
      errors: any[];
      actionReportId?: string;
    } = {
      portfolioStatus: "",
      availableCapital: 0,
      totalCapital: 0,
      openPositionsCount: 0,
      evaluatedSignals: [],
      openedOrders: [],
      monitoredPositions: [],
      rebalanceActions: [],
      errors: [],
    };

    let availableCapital = 0;
    let openPositions: Array<{ symbol: string; positionId: string; pnlPercent: number | null }> = [];

    // Portfolio context fetch — never blocks the cycle
    try {
      const ctxText = await getPortfolioContextForAgent({ portfolioId, tradeDate }, authToken);
      const summary = parsePortfolioSummary(ctxText);
      availableCapital = summary.availableCapital;
      results.totalCapital = summary.totalCapital;
      results.availableCapital = summary.availableCapital;
      results.portfolioStatus = ctxText.length > 300 ? ctxText.slice(0, 300) + "..." : ctxText;
    } catch (err: any) {
      results.errors.push({ type: "portfolio", error: err.message });
      results.portfolioStatus = `Portfolio API unavailable: ${err.message}. Continuing with signal pool.`;
    }

    // Open orders fetch — best-effort
    try {
      const ordersText = await executeGetOrders({ portfolioId, tradeDate, state: "open", mark: "user" }, authToken);
      try {
        const ordersJson = JSON.parse(ordersText);
        const orderList = ordersJson.orders || ordersJson.data?.orders || [];
        for (const o of orderList) {
          if (o.status === "open") {
            openPositions.push({
              symbol: o.symbol || "?",
              positionId: o.orderId || o._id || "?",
              pnlPercent: o.profitPercentage != null ? parseFloat(o.profitPercentage) : null,
            });
          }
        }
      } catch {
        const orderMatches = ordersText.match(/"orderId"\s*:\s*"([^"]+)"\s*,\s*"status"\s*:\s*"open"/g);
        if (orderMatches) {
          for (const m of orderMatches) {
            const idMatch = m.match(/"orderId"\s*:\s*"([^"]+)"/);
            if (idMatch) {
              const pnl = ordersText.match(new RegExp(`"orderId"\\s*:\\s*"${idMatch[1]}"[^}]+"profitPercentage"\\s*:\\s*([\\d.]+)`));
              const sym = ordersText.match(new RegExp(`"orderId"\\s*:\\s*"${idMatch[1]}"[^}]+"symbol"\\s*:\\s*"([^"]+)"`));
              openPositions.push({
                symbol: sym?.[1] || "?",
                positionId: idMatch[1],
                pnlPercent: pnl ? parseFloat(pnl[1]) : null,
              });
            }
          }
        }
      }
    } catch (err: any) {
      results.errors.push({ type: "orders", error: err.message });
    }

    results.openPositionsCount = openPositions.length;

    // Rebalancing — best-effort based on whatever positions we got
    try {
      const rebalanceActions = calculateRebalancing(openPositions);
      results.rebalanceActions = rebalanceActions
        .filter(r => r.suggestion !== "KEEP")
        .map(r => ({
          symbol: r.symbol,
          positionId: r.positionId,
          action: r.suggestion === "CLOSE" ? "CLOSE_LONG" : "CLOSE_LONG",
          reason: r.reason,
          pnlPercent: r.pnlPercent,
        }));

      for (const act of results.rebalanceActions) {
        if (act.action === "CLOSE_LONG") {
          try {
            const closeResult = await executeRunMonitoring({
              positionId: act.positionId,
              tradeDate,
              forceClose: true,
            }, authToken);
            act.status = "closed";
            act.result = closeResult.slice(0, 200);
          } catch (err: any) {
            act.status = "error";
            act.error = err.message;
            results.errors.push({ type: "close", symbol: act.symbol, error: err.message });
          }
        }
      }
    } catch (err: any) {
      results.errors.push({ type: "rebalancing", error: err.message });
    }

    try {
      const signalText = await executeGetSignalPool({ tradeDate, limit: 10 }, authToken);
      const rawSignals = parsePoolSignals(signalText);

      if (rawSignals.length === 0) {
        results.evaluatedSignals = [{ note: "No signals available in pool" }];
        const report = await saveAgentActionReport({
          portfolioId,
          portfolioStatus: `No signals found. Capital: $${availableCapital}. Open positions: ${openPositions.length}`,
          actions: results.rebalanceActions.map(a => ({
            signalId: a.symbol,
            action: a.action as any,
            orderId: a.positionId,
            confidence: 0.8,
            capital: 0,
            justification: a.reason,
          })),
        });
        results.actionReportId = String(report._id);
        return JSON.stringify(results);
      }

      const topSignals = rawSignals.slice(0, maxSignals);
      const marketDataMap = new Map<string, any>();

      for (const sig of topSignals) {
        try {
          const [mdText, newsText] = await Promise.all([
            executeGetMarketData({ symbol: sig.symbol, tradeDate }, authToken),
            executeSearchNews({ symbols: sig.symbol, tradeDate }, authToken),
          ]);
          marketDataMap.set(sig.symbol, {
            ...parseMarketData(mdText),
            rawMarketData: mdText.slice(0, 150),
            newsSummary: newsText.slice(0, 150),
          });
        } catch (err: any) {
          marketDataMap.set(sig.symbol, { trend: "neutral", rsi: null, profitPercent: 0, error: err.message });
          results.errors.push({ type: "marketData", symbol: sig.symbol, error: err.message });
        }
      }

      const scoredSignals = classifySignals(topSignals, marketDataMap);

      for (const sig of scoredSignals) {
        const md = marketDataMap.get(sig.symbol);
        try {
          await executeSaveSignalAnalysis({
            orderId: sig.orderId,
            suggestion: sig.suggestion,
            confidence: sig.confidence,
            justification: `Score=${sig.compositeScore.toFixed(3)}, Trend=${md?.trend || "?"}, RSI=${md?.rsi ?? "?"}, WinRate=${(sig.botWinRate * 100).toFixed(0)}%. ${sig.reason}`,
            model: "decision-engine",
            portfolioId,
          }, authToken);
        } catch (err: any) {
          results.errors.push({ type: "saveAnalysis", symbol: sig.symbol, error: err.message });
        }

        results.evaluatedSignals.push({
          symbol: sig.symbol,
          orderId: sig.orderId,
          strategy: sig.strategy,
          compositeScore: sig.compositeScore,
          confidence: sig.confidence,
          suggestion: sig.suggestion,
          reason: sig.reason,
        });
      }

      const allocations = calculateAllocations({
        availableCapital,
        signals: scoredSignals,
        openPositionsCount: openPositions.length,
        openPositionsSymbols: openPositions.map(p => p.symbol),
      });

      for (const alloc of allocations) {
        const signal = scoredSignals.find(s => s.orderId === alloc.signalId);
        if (!signal) continue;

        try {
          const orderResult = await executeOpenOrder({
            portfolioId,
            orderId: alloc.signalId,
            capital: alloc.allocatedCapital,
            tradeDate,
            mark: "user",
          }, authToken);

          results.openedOrders.push({
            symbol: alloc.symbol,
            orderId: alloc.signalId,
            capital: alloc.allocatedCapital,
            status: "opened",
            riskAmount: alloc.riskAmount,
            result: orderResult.slice(0, 200),
          });
        } catch (err: any) {
          const errMsg = String(err.message);
          if (errMsg.includes("already exists") || errMsg.includes("exists for this botConfigId")) {
            try {
              const monResult = await executeRunMonitoring({
                positionId: alloc.signalId,
                tradeDate,
              }, authToken);
              results.monitoredPositions.push({
                symbol: alloc.symbol,
                positionId: alloc.signalId,
                status: "monitored",
                result: monResult.slice(0, 200),
              });
            } catch (monErr: any) {
              results.monitoredPositions.push({
                symbol: alloc.symbol,
                positionId: alloc.signalId,
                status: "monitor_error",
                error: monErr.message,
              });
            }
          } else {
            results.errors.push({ type: "openOrder", symbol: alloc.symbol, error: errMsg });
          }
        }
      }

      const allActions = [
        ...results.rebalanceActions
          .filter(a => a.status === "closed")
          .map(a => ({
            signalId: a.symbol,
            action: "CLOSE_LONG" as const,
            orderId: a.positionId,
            confidence: 0.8,
            capital: 0,
            justification: a.reason,
          })),
        ...results.openedOrders
          .filter(o => o.status === "opened")
          .map(o => {
            const signal = scoredSignals.find(s => s.orderId === o.orderId);
            return {
              signalId: o.symbol,
              action: signal?.type === "short" ? "OPEN_SHORT" as const : "OPEN_LONG" as const,
              orderId: o.orderId,
              confidence: signal?.confidence ?? 0.7,
              capital: o.capital,
              justification: signal?.reason ?? "Decision engine selection",
            };
          }),
        ...results.monitoredPositions
          .filter(m => m.status === "monitored")
          .map(m => ({
            signalId: m.symbol,
            action: "KEEP" as const,
            orderId: m.positionId,
            confidence: 0.5,
            capital: 0,
            justification: "Position already exists — monitored",
          })),
      ];

      if (allActions.length > 0) {
        try {
          const report = await saveAgentActionReport({
            portfolioId,
            portfolioStatus: `Capital: $${availableCapital}. Open: ${openPositions.length}. Cycle: ${scoredSignals.length} signals evaluated, ${results.openedOrders.length} opened, ${results.monitoredPositions.length} monitored, ${results.rebalanceActions.filter(a => a.status === "closed").length} closed.`,
            actions: allActions,
          });
          results.actionReportId = String(report._id);
        } catch (err: any) {
          results.errors.push({ type: "reportActions", error: err.message });
        }
      }
    } catch (err: any) {
      results.errors.push({ type: "signalPool", error: err.message });
    }

    return JSON.stringify(results);
  },
};

export const executeDecisionCycleDefinition = {
  name: executeDecisionCycleTool.name,
  description: executeDecisionCycleTool.description,
  inputSchema: executeDecisionCycleTool.inputSchema,
};
