import { buildServiceAuthHeaders } from "../../services/api.js";
import { apiLog, truncate } from "../../services/logger.js";
import { config } from "../../config/index.js";

const API_BASE = config.portfolioApi.url;
const NEWS_ENDPOINT = "/v2/market-data-news";

function buildQuery(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      searchParams.append(key, String(value));
    }
  }
  return searchParams.toString();
}

export interface SearchNewsInput {
  symbols: string;
  tradeDate?: string;
  daysAgo?: number;
}

function validateInput(input: unknown): SearchNewsInput {
  if (!input || typeof input !== "object") throw new Error("Invalid input: expected an object");
  const obj = input as Record<string, unknown>;
  if (!obj.symbols || typeof obj.symbols !== "string") throw new Error("Invalid input: symbols is required and must be a comma-separated string");
  if (obj.tradeDate !== undefined && obj.tradeDate !== null) {
    if (typeof obj.tradeDate !== "string") throw new Error("Invalid input: tradeDate must be a string");
    const dateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
    if (!dateRegex.test(obj.tradeDate)) throw new Error("Invalid input: tradeDate must be in ISO 8601 format");
  }
  return {
    symbols: obj.symbols as string,
    tradeDate: obj.tradeDate as string | undefined,
    daysAgo: obj.daysAgo !== undefined ? Number(obj.daysAgo) : undefined,
  };
}

export async function executeSearchNews(input: unknown, authToken?: string): Promise<string> {
  const params = validateInput(input);
  const url = `${API_BASE}${NEWS_ENDPOINT}?${buildQuery({
    symbols: params.symbols,
    tradeDate: params.tradeDate,
    daysAgo: params.daysAgo ?? 2,
    limit: 10,
    toonize: "true",
  })}`;
  apiLog("MarketDataNews", `REQ GET ${url}`);
  const response = await fetch(url, { method: "GET", headers: buildServiceAuthHeaders({}, authToken) });
  const text = await response.text();
  if (!response.ok) throw new Error(`Market Data News API error: ${response.status} — ${url}`);
  apiLog("MarketDataNews", `OK GET ${url} → ${response.status} ${truncate(text)}`);
  return text;
}
