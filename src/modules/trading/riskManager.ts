import type { ScoredSignal } from "./decisionEngine.js";

export interface CapitalAllocation {
  signalId: string;
  symbol: string;
  allocatedCapital: number;
  maxCapital: number;
  riskAmount: number;
  stopLossPct: number;
}

export interface AllocationInput {
  availableCapital: number;
  signals: ScoredSignal[];
  openPositionsCount: number;
  openPositionsSymbols: string[];
}

export interface RebalanceSuggestion {
  symbol: string;
  positionId: string;
  suggestion: "KEEP" | "CLOSE" | "CLOSE_HALF";
  reason: string;
  pnlPercent: number;
}

const MAX_PER_POSITION = 0.25;
const CASH_RESERVE = 0.10;
const STOP_LOSS_PCT = 0.15;
const TAKE_PROFIT_PCT = 0.10;
const MAX_LOSS_PCT = 0.05;

export function calculateAllocations(input: AllocationInput): CapitalAllocation[] {
  const { availableCapital, signals, openPositionsCount, openPositionsSymbols } = input;

  const cashReserve = availableCapital * CASH_RESERVE;
  const usableCapital = availableCapital - cashReserve;
  const maxPerPosition = usableCapital * MAX_PER_POSITION;

  const totalSlots = Math.max(1, 5 - openPositionsCount);
  const eligibleSignals = signals
    .filter(s => s.suggestion === "OPEN_ORDER" && !openPositionsSymbols.includes(s.symbol))
    .slice(0, totalSlots);

  const sumScores = eligibleSignals.reduce((acc, s) => acc + Math.max(0, s.compositeScore), 0);

  if (sumScores <= 0 || eligibleSignals.length === 0) {
    return [];
  }

  return eligibleSignals.map(s => {
    const rawAlloc = usableCapital * (Math.max(0, s.compositeScore) / sumScores);
    const cappedAlloc = Math.min(rawAlloc, maxPerPosition);
    const roundedAlloc = Math.round(cappedAlloc * 100) / 100;

    return {
      signalId: s.orderId,
      symbol: s.symbol,
      allocatedCapital: roundedAlloc,
      maxCapital: maxPerPosition,
      riskAmount: roundedAlloc * STOP_LOSS_PCT,
      stopLossPct: STOP_LOSS_PCT,
    };
  });
}

export function calculateRebalancing(
  openPositions: Array<{ symbol: string; positionId: string; pnlPercent: number | null }>,
): RebalanceSuggestion[] {
  return openPositions.map(pos => {
    const pnl = pos.pnlPercent ?? 0;

    if (pnl <= -MAX_LOSS_PCT) {
      return {
        symbol: pos.symbol,
        positionId: pos.positionId,
        suggestion: "CLOSE",
        reason: `Loss exceeded ${MAX_LOSS_PCT * 100}% threshold (current: ${(pnl * 100).toFixed(2)}%)`,
        pnlPercent: pnl,
      };
    }

    if (pnl >= TAKE_PROFIT_PCT) {
      return {
        symbol: pos.symbol,
        positionId: pos.positionId,
        suggestion: "CLOSE_HALF",
        reason: `Take-profit at ${(TAKE_PROFIT_PCT * 100)}% (current: ${(pnl * 100).toFixed(2)}%)`,
        pnlPercent: pnl,
      };
    }

    return {
      symbol: pos.symbol,
      positionId: pos.positionId,
      suggestion: "KEEP",
      reason: `Position within normal range (P&L: ${(pnl * 100).toFixed(2)}%)`,
      pnlPercent: pnl,
    };
  });
}
