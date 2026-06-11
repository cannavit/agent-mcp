import { buildServiceAuthHeaders } from "../../services/api.js";
import { apiLog, truncate } from "../../services/logger.js";
import { config } from "../../config/index.js";

const API_BASE = config.portfolioApi.url;
const CONTEXT_ENDPOINT = "/v2/portfolio/context";

function buildQuery(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      searchParams.append(key, String(value));
    }
  }
  return searchParams.toString();
}

function validateInput(input: unknown): { portfolioId: string; tradeDate?: string; limitLatestOrders?: number } {
  if (!input || typeof input !== "object") {
    throw new Error("Invalid input: expected an object with portfolioId and optionally tradeDate");
  }
  const obj = input as Record<string, unknown>;
  if (!obj.portfolioId || typeof obj.portfolioId !== "string") {
    throw new Error("Invalid input: portfolioId is required and must be a string");
  }
  if (obj.tradeDate !== undefined && obj.tradeDate !== null) {
    if (typeof obj.tradeDate !== "string") {
      throw new Error("Invalid input: tradeDate must be a string");
    }
    const dateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
    if (!dateRegex.test(obj.tradeDate as string)) {
      throw new Error("Invalid input: tradeDate must be in ISO 8601 format");
    }
  }
  return {
    portfolioId: obj.portfolioId as string,
    tradeDate: obj.tradeDate as string | undefined,
    limitLatestOrders: obj.limitLatestOrders !== undefined ? Number(obj.limitLatestOrders) : undefined,
  };
}

export async function getPortfolioContextForAgent(input: unknown, authToken?: string): Promise<string> {
  const { portfolioId, tradeDate, limitLatestOrders } = validateInput(input);
  const url = `${API_BASE}${CONTEXT_ENDPOINT}/${portfolioId}?${buildQuery({
    tradeDate,
    limitLatestOrders: limitLatestOrders ?? 15,
    toonize: "true",
    addInterest: "false",
    mark: "user",
  })}`;
  apiLog("Portfolio", `REQ GET ${url}`);
  const response = await fetch(url, {
    method: "GET",
    headers: buildServiceAuthHeaders({}, authToken),
  });

  const text = await response.text();
  if (!response.ok) throw new Error(`Portfolio API error: ${response.status} — ${url}`);
  apiLog("Portfolio", `OK GET ${url} → ${response.status} ${truncate(text)}`);
  return text;
}

export async function getPortfolioContext(portfolioId: string, tradeDate?: string): Promise<string> {
  return getPortfolioContextForAgent({ portfolioId, tradeDate });
}
