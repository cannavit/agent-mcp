import { buildServiceAuthHeaders } from "../../services/api.js";
import { apiLog, truncate } from "../../services/logger.js";
import { config } from "../../config/index.js";

const API_BASE = config.portfolioApi.url;
const ORDER_ENDPOINT = "/v2/order";

function buildQuery(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      searchParams.append(key, String(value));
    }
  }
  return searchParams.toString();
}

export interface GetOrderUserInput {
  orderId: string;
  mark?: "bot" | "user" | "performanceTest";
}

function validateInput(input: unknown): GetOrderUserInput {
  if (!input || typeof input !== "object") throw new Error("Invalid input: expected an object");
  const obj = input as Record<string, unknown>;
  if (!obj.orderId || typeof obj.orderId !== "string") throw new Error("Invalid input: orderId is required");
  const mark = (obj.mark as string) || "user";
  if (!["bot", "user", "performanceTest"].includes(mark)) {
    throw new Error('Invalid input: mark must be "bot", "user", or "performanceTest"');
  }
  return {
    orderId: obj.orderId as string,
    mark: mark as "bot" | "user" | "performanceTest",
  };
}

export async function executeGetOrderUser(input: unknown, authToken?: string): Promise<string> {
  const params = validateInput(input);
  const url = `${API_BASE}${ORDER_ENDPOINT}?${buildQuery({
    orderId: params.orderId,
    mark: params.mark,
  })}`;
  apiLog("OrderUser", `REQ GET ${url}`);
  const response = await fetch(url, { method: "GET", headers: buildServiceAuthHeaders({}, authToken) });
  const text = await response.text();
  if (!response.ok) throw new Error(`Order API error: ${response.status} — ${url}`);
  apiLog("OrderUser", `OK GET ${url} → ${response.status} ${truncate(text)}`);
  return text;
}
