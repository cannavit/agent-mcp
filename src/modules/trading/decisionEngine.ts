export interface PoolSignal {
  symbol: string;
  type: "long" | "short";
  orderId: string;
  strategy: string;
  openedHours: number;
  price: number;
  profitPercent: number;
  score: number;
  botWinRate: number;
  botWinTotal: number;
}

export interface ScoredSignal extends PoolSignal {
  compositeScore: number;
  confidence: number;
  suggestion: "OPEN_ORDER" | "SKIP";
  reason: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function parsePoolSignals(text: string): PoolSignal[] {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const signals: PoolSignal[] = [];
  let inTable = false;
  let headerIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^Symbol\s+\|/.test(line)) {
      inTable = true;
      headerIdx = i;
      continue;
    }
    if (inTable && headerIdx >= 0 && i > headerIdx) {
      if (line.startsWith("---") || line.startsWith("Legend") || line.startsWith("Total:")) break;
      const parts = line.split("|").map(p => p.trim()).filter(Boolean);
      const hasType = lines[headerIdx].includes("Type");
      const sigIdx = hasType ? 1 : 0;
      const orderIdx = hasType ? 2 : 1;
      const stratIdx = hasType ? 3 : 2;
      const openedIdx = hasType ? 4 : 3;
      const priceIdx = hasType ? 5 : 4;
      const profitIdx = hasType ? 6 : 5;
      const scoreIdx = hasType ? 7 : 6;
      const winRateIdx = hasType ? 8 : 7;
      const minParts = hasType ? 8 : 7;
      if (parts.length >= minParts) {
        const winRateMatch = parts.length > winRateIdx ? parts[winRateIdx].match(/(\d+)\/(\d+)/) : null;
        const botWins = winRateMatch ? parseInt(winRateMatch[1]) : 0;
        const botTotal = winRateMatch ? parseInt(winRateMatch[2]) : 1;
        const rawType = hasType ? (parts[1] || "").toLowerCase() : "long";
        signals.push({
          symbol: parts[0],
          type: rawType === "short" ? "short" : "long",
          orderId: parts[orderIdx],
          strategy: parts[stratIdx],
          openedHours: parseFloat(parts[openedIdx]) || 0,
          price: parseFloat(parts[priceIdx]) || 0,
          profitPercent: parseFloat(parts[profitIdx]) || 0,
          score: parseFloat(parts[scoreIdx]) || 0,
          botWinRate: botTotal > 0 ? botWins / botTotal : 0.5,
          botWinTotal: botTotal,
        });
      }
    }
  }
  return signals;
}

export interface MarketDataSummary {
  trend: "bullish" | "bearish" | "neutral";
  rsi: number | null;
  profitPercent: number;
}

export function parseMarketData(text: string): MarketDataSummary {
  const trendMatch = text.match(/Trend:\s*(bullish|bearish|neutral)/i);
  const rsiMatch = text.match(/RSI[:\s]*([\d.]+)/);
  const profitMatch = text.match(/Profit%:\s*([+-]?[\d.]+)/);
  const priceMatch = text.match(/Current:\s*([\d.]+)/);
  const openMatch = text.match(/Open:\s*([\d.]+)/);

  let profitPercent = 0;
  if (priceMatch && openMatch) {
    const price = parseFloat(priceMatch[1]);
    const open = parseFloat(openMatch[1]);
    if (open > 0) profitPercent = ((price - open) / open) * 100;
  }

  return {
    trend: (trendMatch?.[1]?.toLowerCase() as "bullish" | "bearish" | "neutral") || "neutral",
    rsi: rsiMatch ? parseFloat(rsiMatch[1]) : null,
    profitPercent,
  };
}

export interface PortfolioSummary {
  availableCapital: number;
  totalCapital: number;
  openPositionSymbols: string[];
}

export function parsePortfolioSummary(text: string): PortfolioSummary {
  const currentMatch = text.match(/CURRENT CAPITAL:\s*([\d,.]+)/);
  const startMatch = text.match(/START CAPITAL:\s*([\d,.]+)/);
  const totalCapital = currentMatch ? parseFloat(currentMatch[1].replace(/,/g, "")) : 0;
  const startCapital = startMatch ? parseFloat(startMatch[1].replace(/,/g, "")) : totalCapital;

  const orderLines = text.split("\n").filter(l => l.includes('"status":"open"') || l.includes('"symbol":'));
  const openPositionSymbols: string[] = [];
  for (const line of orderLines) {
    const symMatch = line.match(/"symbol"\s*:\s*"([^"]+)"/);
    if (symMatch && !openPositionSymbols.includes(symMatch[1])) {
      openPositionSymbols.push(symMatch[1]);
    }
  }
  const ordersSection = text.match(/"orders"\s*:\s*\[([\s\S]*?)\]/);
  if (ordersSection) {
    const symMatches = ordersSection[1].match(/"symbol"\s*:\s*"([^"]+)"/g);
    if (symMatches) {
      for (const m of symMatches) {
        const s = m.match(/"symbol"\s*:\s*"([^"]+)"/)?.[1];
        if (s && !openPositionSymbols.includes(s)) openPositionSymbols.push(s);
      }
    }
  }

  return {
    availableCapital: startCapital,
    totalCapital,
    openPositionSymbols,
  };
}

export function calculateCompositeScore(signal: PoolSignal): number {
  const profitScore = clamp(signal.profitPercent / 5, -1, 1);
  const scoreNormalized = clamp(signal.score / 500, -1, 1);
  const winRateScore = signal.botWinRate * 2 - 1;
  const hoursScore = clamp(1 - signal.openedHours / 168, -1, 1);

  const technical = profitScore * 0.30;
  const momentum = scoreNormalized * 0.25;
  const reliability = winRateScore * 0.25;
  const freshness = hoursScore * 0.20;

  return clamp(technical + momentum + reliability + freshness, -1, 1);
}

export function classifySignals(
  signals: PoolSignal[],
  marketDataMap: Map<string, MarketDataSummary>,
): ScoredSignal[] {
  return signals.map(signal => {
    const md = marketDataMap.get(signal.symbol);
    const baseScore = calculateCompositeScore(signal);

    let trendBonus = 0;
    if (md) {
      if (signal.type === "short" && md.trend === "bullish") {
        trendBonus = -0.4;
      } else if (signal.type === "long" && md.trend === "bearish") {
        trendBonus = -0.4;
      } else {
        if (md.trend === "bullish") trendBonus = 0.15;
        else if (md.trend === "bearish") trendBonus = -0.15;
      }
      if (md.rsi !== null && md.rsi < 30) trendBonus += 0.1;
      else if (md.rsi !== null && md.rsi > 70) trendBonus -= 0.1;
    }

    if (signal.type === "short" && signal.profitPercent < -3) {
      trendBonus -= 0.2;
    }
    if (signal.type === "long" && signal.profitPercent > 5) {
      trendBonus -= 0.2;
    }

    const compositeScore = clamp(baseScore + trendBonus, -1, 1);
    const confidence = sigmoid(compositeScore * 1.5 - 0.25);

    let suggestion: "OPEN_ORDER" | "SKIP";
    let reason: string;

    if (compositeScore > 0.45) {
      suggestion = "OPEN_ORDER";
      reason = `Strong setup (score=${compositeScore.toFixed(2)}, confidence=${(confidence * 100).toFixed(0)}%)`;
    } else if (compositeScore < 0.15) {
      suggestion = "SKIP";
      reason = `Weak setup (score=${compositeScore.toFixed(2)}, confidence=${(confidence * 100).toFixed(0)}%)`;
    } else {
      suggestion = signal.botWinRate > 0.4 ? "OPEN_ORDER" : "SKIP";
      reason = `Marginal setup (score=${compositeScore.toFixed(2)}), ${signal.botWinRate > 0.4 ? "but decent win rate" : "low win rate"}`;
    }

    return { ...signal, compositeScore, confidence, suggestion, reason };
  }).sort((a, b) => b.compositeScore - a.compositeScore);
}
