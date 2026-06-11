import { buildServiceAuthHeaders } from "../../services/api.js";
import { apiLog, truncate } from "../../services/logger.js";
import { config } from "../../config/index.js";

const API_BASE = config.portfolioApi.url;
const OPEN_ORDER_ENDPOINT = "/v1/order/open-follower";

function buildQuery(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.append(key, String(value));
    }
  }
  return searchParams.toString();
}

export interface OpenOrderInput {
  portfolioId: string;
  orderId: string;
  capital: number;
  tradeDate?: string;
  mark?: string;
}

function validateInput(input: unknown): OpenOrderInput {
  if (!input || typeof input !== "object") throw new Error("Invalid input: expected an object");
  const obj = input as Record<string, unknown>;
  if (!obj.portfolioId || typeof obj.portfolioId !== "string") throw new Error("Invalid input: portfolioId is required");
  if (!obj.orderId || typeof obj.orderId !== "string") throw new Error("Invalid input: orderId is required");
  const capital = Number(obj.capital);
  if (isNaN(capital) || capital <= 0) throw new Error("Invalid input: capital must be a positive number");
  if (obj.tradeDate !== undefined && obj.tradeDate !== null && obj.tradeDate !== "") {
    if (typeof obj.tradeDate !== "string") throw new Error("Invalid input: tradeDate must be a string");
    const dateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
    if (!dateRegex.test(obj.tradeDate)) throw new Error("Invalid input: tradeDate must be in ISO 8601 format");
  }
  return {
    portfolioId: obj.portfolioId as string,
    orderId: obj.orderId as string,
    capital,
    tradeDate: obj.tradeDate as string | undefined,
    mark: (obj.mark as string) || undefined,
  };
}

export async function executeOpenOrder(input: unknown, authToken?: string): Promise<string> {
  const params = validateInput(input);
  const url = `${API_BASE}${OPEN_ORDER_ENDPOINT}/${params.portfolioId}/order/${params.orderId}?${buildQuery({
    marketDataDelayMin: 20,
    timezone: "UTC",
    capital: params.capital,
    mark: params.mark || "bot",
    tradeDate: params.tradeDate || undefined,
  })}`;
  apiLog("OpenOrder", `REQ POST ${url}`);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      ...buildServiceAuthHeaders({}, authToken),
      accept: "application/json",
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Open Order API error: ${response.status} - ${truncate(text)} — ${url}`);
  apiLog("OpenOrder", `OK POST ${url} → ${response.status} ${truncate(text)}`);
  return text;
}
