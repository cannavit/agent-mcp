import { buildServiceAuthHeaders } from "../../services/api.js";
import { apiLog, truncate } from "../../services/logger.js";
import { config } from "../../config/index.js";

const API_BASE = config.portfolioApi.url;
const ORDERS_ENDPOINT = "/v1/orders";

function buildQuery(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      searchParams.append(key, String(value));
    }
  }
  return searchParams.toString();
}

export interface RunMonitoringInput {
  positionId: string;
  tradeDate?: string;
  forceClose?: boolean;
}

function validateInput(input: unknown): RunMonitoringInput {
  if (!input || typeof input !== "object") throw new Error("Invalid input: expected an object");
  const obj = input as Record<string, unknown>;
  if (!obj.positionId || typeof obj.positionId !== "string") throw new Error("Invalid input: positionId is required");
  if (obj.tradeDate !== undefined && obj.tradeDate !== null) {
    if (typeof obj.tradeDate !== "string") throw new Error("Invalid input: tradeDate must be a string");
    const dateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
    if (!dateRegex.test(obj.tradeDate)) throw new Error("Invalid input: tradeDate must be in ISO 8601 format");
  }
  return {
    positionId: obj.positionId as string,
    tradeDate: obj.tradeDate as string | undefined,
    forceClose: obj.forceClose === true,
  };
}

export async function executeRunMonitoring(input: unknown, authToken?: string): Promise<string> {
  const params = validateInput(input);
  const url = `${API_BASE}${ORDERS_ENDPOINT}?${buildQuery({
    tradeDate: params.tradeDate,
    marketDataDelayMin: 20,
    timezone: "UTC",
    positionId: params.positionId,
    forceClose: params.forceClose ? "true" : undefined,
  })}`;
  apiLog("RunMonitoring", `REQ DELETE ${url}`);
  const response = await fetch(url, {
    method: "DELETE",
    headers: { ...buildServiceAuthHeaders({}, authToken), accept: "application/json" },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Monitoring API error: ${response.status} - ${truncate(text)} — ${url}`);
  apiLog("RunMonitoring", `OK DELETE ${url} → ${response.status} ${truncate(text)}`);
  return text;
}
