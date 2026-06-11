import { buildServiceAuthHeaders } from "../../services/api.js";
import { apiLog, truncate } from "../../services/logger.js";
import { config } from "../../config/index.js";

const API_BASE = config.portfolioApi.url;
const MARKET_DATA_ENDPOINT = "/v2/market-data/context";

function buildQuery(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      searchParams.append(key, String(value));
    }
  }
  return searchParams.toString();
}

export interface GetMarketDataInput {
  symbol: string;
  tradeDate?: string;
  limitDay?: number;
  limitHour?: number;
}

function validateInput(input: unknown): GetMarketDataInput {
  if (!input || typeof input !== "object") throw new Error("Invalid input: expected an object");
  const obj = input as Record<string, unknown>;
  if (!obj.symbol || typeof obj.symbol !== "string") throw new Error("Invalid input: symbol is required");
  if (obj.tradeDate !== undefined && obj.tradeDate !== null) {
    if (typeof obj.tradeDate !== "string") throw new Error("Invalid input: tradeDate must be a string");
    const dateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
    if (!dateRegex.test(obj.tradeDate)) throw new Error("Invalid input: tradeDate must be in ISO 8601 format");
  }
  return {
    symbol: obj.symbol as string,
    tradeDate: obj.tradeDate as string | undefined,
    limitDay: obj.limitDay !== undefined ? Number(obj.limitDay) : undefined,
    limitHour: obj.limitHour !== undefined ? Number(obj.limitHour) : undefined,
  };
}

export async function executeGetMarketData(input: unknown, authToken?: string): Promise<string> {
  const params = validateInput(input);
  const url = `${API_BASE}${MARKET_DATA_ENDPOINT}?${buildQuery({
    symbol: params.symbol,
    tradeDate: params.tradeDate,
    interval: "1Hour",
    limitDay: params.limitDay ?? 20,
    limitHour: params.limitHour ?? 30,
    showMarketDataDates: "false",
    toonize: "true",
  })}`;
  apiLog("MarketData", `REQ GET ${url}`);
  const response = await fetch(url, { method: "GET", headers: buildServiceAuthHeaders({}, authToken) });
  const text = await response.text();
  if (!response.ok) throw new Error(`Market Data API error: ${response.status} — ${url}`);
  apiLog("MarketData", `OK GET ${url} → ${response.status} ${truncate(text)}`);
  return text;
}
