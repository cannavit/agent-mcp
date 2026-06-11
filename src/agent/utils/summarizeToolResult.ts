const MAX_TOOL_RESULT_CHARS = 2000;

const SIGNAL_TABLE_ROW = /^\s*\|\s*[A-Z]+\s*\|/;

function extractValue(text: string, pattern: RegExp): string | null {
  const m = text.match(pattern);
  return m ? m[1].trim() : null;
}

function trimJsonSuffix(text: string): string {
  const braceIdx = text.lastIndexOf("{\"success\"");
  if (braceIdx >= 0) {
    return text.slice(0, braceIdx).trim();
  }
  return text;
}

function extractCapitalFromPortfolioStatus(text: string): string {
  const cleanText = trimJsonSuffix(text);
  const cap = extractValue(cleanText, /CURRENT CAPITAL:\s*([\d,.\s]+)/);
  const start = extractValue(cleanText, /START CAPITAL:\s*([\d,.\s]+)/);
  if (cap) return `Capital: $${cap}${start ? ` (start: $${start})` : ""}`;
  const profit = extractValue(cleanText, /TOTAL PROFIT:\s*([^->]+)/);
  return profit ? `Capital info: ${profit}` : "";
}

function signalToText(s: any): string {
  if (s.note) return s.note;
  const sym = s.symbol || "?";
  const score = s.score != null ? s.score.toFixed(2) : "?";
  const conf = s.confidence != null ? (s.confidence * 100).toFixed(0) : "?";
  const sug = s.suggestion || "?";
  return `${sym} score=${score} confidence=${conf}% suggestion=${sug}`;
}

function orderToText(o: any): string {
  return `${o.symbol || "?"} capital=$${o.capital || 0} status=${o.status || "?"}`;
}

function rebalanceToText(r: any): string {
  return `${r.symbol || "?"} ${r.action || "?"}: ${r.reason || "?"}`;
}

export function extractKeyMetrics(result: string): string {
  try {
    const parsed = JSON.parse(result);
    if (parsed && typeof parsed === "object") {
      const isSmall = result.length < 500;
      const hasKnownFields = "portfolioStatus" in parsed || "evaluatedSignals" in parsed ||
        "openedOrders" in parsed || "monitoredPositions" in parsed ||
        "rebalanceActions" in parsed || "errors" in parsed;

      if (isSmall && !hasKnownFields) {
        return result;
      }

      const parts: string[] = [];

      if (parsed.availableCapital != null) {
        const cap = Number(parsed.availableCapital);
        parts.push(`Available capital: $${cap.toFixed(2)}`);
      } else {
        const capText = extractCapitalFromPortfolioStatus(parsed.portfolioStatus || "");
        if (capText) parts.push(capText);
      }

      if (parsed.openPositionsCount != null) {
        parts.push(`Open positions: ${parsed.openPositionsCount}`);
      }

      if (Array.isArray(parsed.evaluatedSignals)) {
        if (parsed.evaluatedSignals.length === 0) {
          parts.push("Signals: none evaluated");
        } else {
          const sigs = parsed.evaluatedSignals.slice(0, 5).map(signalToText);
          if (parsed.evaluatedSignals.length > 5) {
            sigs.push(`...and ${parsed.evaluatedSignals.length - 5} more`);
          }
          parts.push(`Signals (${parsed.evaluatedSignals.length}): ${sigs.join("; ")}`);
        }
      }

      if (Array.isArray(parsed.openedOrders) && parsed.openedOrders.length > 0) {
        parts.push(`Opened: ${parsed.openedOrders.map(orderToText).join("; ")}`);
      }

      if (Array.isArray(parsed.monitoredPositions) && parsed.monitoredPositions.length > 0) {
        parts.push(`Monitored: ${parsed.monitoredPositions.length} position(s)`);
      }

      if (Array.isArray(parsed.rebalanceActions)) {
        const closed = parsed.rebalanceActions.filter((a: any) => a.status === "closed");
        if (closed.length > 0) {
          parts.push(`Rebalanced: ${closed.map(rebalanceToText).join("; ")}`);
        }
        const attempted = parsed.rebalanceActions.filter((a: any) => !a.status || a.status === "error");
        if (attempted.length > 0) {
          parts.push(`Rebalance errors: ${attempted.map((a: any) => `${a.symbol}: ${a.error || "unknown"}`).join("; ")}`);
        }
      }

      if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
        parts.push(`Errors: ${parsed.errors.map((e: any) => `${e.type || ""}: ${e.error || e.symbol || "?"}`).join("; ")}`);
      }

      if (parsed.actionReportId) {
        parts.push(`Report: ${parsed.actionReportId}`);
      }

      return parts.length > 0 ? parts.join(". ") : "(no structured data)";
    }
  } catch {}

  if (result.length <= MAX_TOOL_RESULT_CHARS) return result;

  const lines = result.split("\n");
  const kept: string[] = [];
  let signalTableStarted = false;
  let signalTableRows = 0;
  const MAX_SIGNAL_ROWS = 8;

  for (const line of lines) {
    if (line.includes("CURRENT CAPITAL:") || line.includes("START CAPITAL:") || line.includes("TOTAL PROFIT:")) {
      kept.push(line);
      continue;
    }
    if (line.includes("OrderId") && line.includes("Symbol") && line.includes("Strategy")) {
      signalTableStarted = true;
      kept.push(line);
      continue;
    }
    if (signalTableStarted && SIGNAL_TABLE_ROW.test(line)) {
      if (signalTableRows < MAX_SIGNAL_ROWS) {
        kept.push(line);
        signalTableRows++;
      }
      continue;
    }
    if (line.includes("Legend:")) {
      signalTableStarted = false;
      kept.push(line);
      continue;
    }
    if (line.includes("Total:")) {
      kept.push(line);
      continue;
    }
    if (line.startsWith("--- ") && line.includes(" CONTEXT")) {
      kept.push(line);
      continue;
    }
    if (line.includes("Trend:") || line.includes("RSI:") || line.includes("Bias:") || line.includes("Current:") || line.includes("Open:") || line.includes("High:") || line.includes("Low:")) {
      kept.push(line);
      continue;
    }
    if (line.startsWith("Symbol |") || line.startsWith("1.") || line.startsWith("Source:") || line.startsWith("Date:")) {
      kept.push(line);
      continue;
    }
    if (line.includes("success") || line.includes("orderId") || line.includes("analysisId") || line.includes("error")) {
      if (line.length < 300) kept.push(line);
    }
  }

  let result_text = kept.join("\n");
  if (result_text.length > MAX_TOOL_RESULT_CHARS) {
    result_text = result_text.slice(0, MAX_TOOL_RESULT_CHARS) + "\n...(truncated)";
  }
  return result_text;
}

function stripJsonObjects(text: string): string {
  const result: string[] = [];
  let depth = 0;
  let inString = false;
  let escape = false;
  let currentStart = -1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === "{") {
      if (depth === 0) {
        currentStart = i;
      }
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0 && currentStart >= 0) {
        const jsonBlock = text.slice(currentStart, i + 1);
        if (jsonBlock.length > 80) {
          result.push("");
          currentStart = -1;
          continue;
        }
        result.push(jsonBlock);
        currentStart = -1;
        continue;
      }
    }

    if (depth === 0) {
      result.push(ch);
    }
  }

  if (depth > 0 && currentStart >= 0) {
    result.push(text.slice(currentStart));
  }

  return result.join("");
}

export function cleanAgentResponse(content: string): string {
  if (!content) return content;

  let cleaned = stripJsonObjects(content);

  cleaned = cleaned.replace(/Pool Signals[^\n]*\n[\s\S]*?Legend:[^\n]*(?:\n|$)/g, "");
  cleaned = cleaned.replace(/--- \w+ MARKET DATA CONTEXT[\s\S]*?(?=\n---|\n$|$)/g, "");
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n");

  const jsonBlockRegex = /```(?:json)?\s*\n[\s\S]*?\n```/g;
  cleaned = cleaned.replace(jsonBlockRegex, "");

  cleaned = cleaned.split("\n").map(l => l.trimRight()).filter((line, idx, arr) => {
    const trimmed = line.trim();
    if (!trimmed && idx > 0 && !arr[idx - 1]?.trim()) return false;
    if (/^"\w+":/.test(trimmed) && trimmed.endsWith(",")) return false;
    if (trimmed.startsWith("{") && trimmed.endsWith("}") && trimmed.length > 50) return false;
    return true;
  }).join("\n");

  cleaned = cleaned.replace(/\n{3,}/g, "\n\n").trim();

  return cleaned || content;
}
