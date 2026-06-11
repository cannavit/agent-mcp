import { getPortfolioContextForAgent } from "../../modules/trading/portfolio.js";
import { executeGetOrders } from "../../modules/trading/orders.js";
import { executeRunMonitoring } from "../../modules/trading/runMonitoring.js";
import { parsePortfolioSummary } from "../../modules/trading/decisionEngine.js";
import { calculateRebalancing } from "../../modules/trading/riskManager.js";
import { saveAgentActionReport } from "../../memory/agentAction.js";
import type { MCPTool } from "./types.js";

export const runRebalancingTool: MCPTool = {
  name: "runRebalancing",
  description: `[MCP] Evaluate all open positions and execute rebalancing actions.
Checks each open position against take-profit (close at +10%) and stop-loss (close at -5%) thresholds.
Returns which positions were kept, closed, or partially closed.
USE when user asks to rebalance, take profits, cut losses, or review open positions.`,
  inputSchema: {
    type: "object",
    properties: {
      portfolioId: {
        type: "string",
        description: "Portfolio ID",
      },
      tradeDate: {
        type: "string",
        description: "Trade date in ISO 8601 format (optional)",
      },
    },
    required: ["portfolioId"],
  },
  tags: ["portfolio", "rebalance", "risk", "positions"],
  requiresPortfolio: true,
  handler: async (input, context) => {
    const portfolioId = (input.portfolioId as string) || context?.portfolioId;
    const tradeDate = (input.tradeDate as string) || context?.tradeDate;
    const authToken = context?.authToken;

    if (!portfolioId) throw new Error("portfolioId is required for runRebalancing");

    const result: {
      evaluatedPositions: any[];
      closedPositions: any[];
      errors: any[];
      actionReportId?: string;
      portfolioStatus: string;
    } = {
      evaluatedPositions: [],
      closedPositions: [],
      errors: [],
      portfolioStatus: "",
    };

    try {
      const ctxText = await getPortfolioContextForAgent({ portfolioId, tradeDate }, authToken);
      const summary = parsePortfolioSummary(ctxText);
      result.portfolioStatus = ctxText.length > 500 ? ctxText.slice(0, 500) + "..." : ctxText;

      const ordersText = await executeGetOrders({ portfolioId, tradeDate, state: "open", mark: "user" }, authToken);

      const openPositions: Array<{ symbol: string; positionId: string; pnlPercent: number | null }> = [];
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

      if (openPositions.length === 0) {
        return JSON.stringify({ ...result, evaluatedPositions: [], closedPositions: [], note: "No open positions to rebalance" });
      }

      const suggestions = calculateRebalancing(openPositions);
      result.evaluatedPositions = suggestions.map(s => ({
        symbol: s.symbol,
        positionId: s.positionId,
        suggestion: s.suggestion,
        pnlPercent: s.pnlPercent,
        reason: s.reason,
      }));

      for (const sug of suggestions) {
        if (sug.suggestion === "KEEP") continue;

        try {
          const closeResult = await executeRunMonitoring({
            positionId: sug.positionId,
            tradeDate,
            forceClose: sug.suggestion === "CLOSE",
          }, authToken);

          result.closedPositions.push({
            symbol: sug.symbol,
            positionId: sug.positionId,
            action: sug.suggestion === "CLOSE" ? "CLOSE_LONG" : "CLOSE_HALF",
            pnlPercent: sug.pnlPercent,
            reason: sug.reason,
            status: "closed",
            result: closeResult.slice(0, 200),
          });
        } catch (err: any) {
          result.errors.push({
            symbol: sug.symbol,
            positionId: sug.positionId,
            action: sug.suggestion,
            error: err.message,
          });
        }
      }

      const allActions = result.closedPositions.map(p => ({
        signalId: p.symbol,
        action: p.action as "CLOSE_LONG",
        orderId: p.positionId,
        confidence: 0.8,
        capital: 0,
        justification: p.reason,
      }));

      if (allActions.length > 0) {
        try {
          const report = await saveAgentActionReport({
            portfolioId,
            portfolioStatus: `Rebalancing cycle: ${openPositions.length} positions checked, ${result.closedPositions.length} closed. Available capital: $${summary.availableCapital}`,
            actions: allActions,
          });
          result.actionReportId = String(report._id);
        } catch (err: any) {
          result.errors.push({ type: "reportActions", error: err.message });
        }
      }
    } catch (err: any) {
      result.errors.push({ type: "rebalancing", error: err.message });
    }

    return JSON.stringify(result);
  },
};

export const runRebalancingDefinition = {
  name: runRebalancingTool.name,
  description: runRebalancingTool.description,
  inputSchema: runRebalancingTool.inputSchema,
};
