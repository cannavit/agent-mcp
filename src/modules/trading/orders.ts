import { buildServiceAuthHeaders } from "../../services/api.js";
import { apiLog, truncate } from "../../services/logger.js";
import { config } from "../../config/index.js";

const API_BASE = config.portfolioApi.url;
const ORDERS_ENDPOINT = "/v2/orders";

function buildQuery(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      searchParams.append(key, String(value));
    }
  }
  return searchParams.toString();
}

export interface GetOrdersInput {
  portfolioId: string;
  tradeDate?: string;
  state?: "open" | "close" | "open,close";
  symbol?: string;
  limit?: number;
  page?: number;
  mark?: string;
}

function validateInput(input: unknown): GetOrdersInput {
  if (!input || typeof input !== "object") throw new Error("Invalid input: expected an object");
  const obj = input as Record<string, unknown>;
  if (!obj.portfolioId || typeof obj.portfolioId !== "string") throw new Error("Invalid input: portfolioId is required");
  if (obj.tradeDate !== undefined && obj.tradeDate !== null) {
    if (typeof obj.tradeDate !== "string") throw new Error("Invalid input: tradeDate must be a string");
    const dateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
    if (!dateRegex.test(obj.tradeDate)) throw new Error("Invalid input: tradeDate must be in ISO 8601 format");
  }
  if (obj.state && !["open", "close", "open,close"].includes(obj.state as string)) {
    throw new Error('Invalid input: state must be "open", "close", or "open,close"');
  }
  return {
    portfolioId: obj.portfolioId as string,
    tradeDate: obj.tradeDate as string | undefined,
    state: (obj.state as "open" | "close" | "open,close") || "open,close",
    symbol: obj.symbol as string | undefined,
    limit: obj.limit !== undefined ? Number(obj.limit) : undefined,
    page: obj.page !== undefined ? Number(obj.page) : undefined,
    mark: (obj.mark as string) || undefined,
  };
}

export async function executeGetOrders(input: unknown, authToken?: string): Promise<string> {
  const params = validateInput(input);
  const url = `${API_BASE}${ORDERS_ENDPOINT}?${buildQuery({
    state: params.state,
    portfolioId: params.portfolioId,
    limit: params.limit ?? 20,
    page: params.page ?? 1,
    tradeDate: params.tradeDate,
    symbol: params.symbol,
    onlySummary: "false",
    stages: "production",
    formatSummaryCard: "true",
    mark: params.mark || "user",
  })}`;
  apiLog("Orders", `REQ GET ${url}`);
  const response = await fetch(url, { method: "GET", headers: buildServiceAuthHeaders({}, authToken) });
  const text = await response.text();
  if (!response.ok) throw new Error(`Orders API error: ${response.status} — ${url}`);
  apiLog("Orders", `OK GET ${url} → ${response.status} ${truncate(text)}`);
  return text;
}
