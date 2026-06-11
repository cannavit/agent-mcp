import { buildServiceAuthHeaders } from "../../services/api.js";
import { apiLog, truncate } from "../../services/logger.js";
import { config } from "../../config/index.js";

const API_BASE = config.portfolioApi.url;
const MARK_ENDPOINT = "/context/v2/pool-signals";

export interface MarkSignalInput {
  orderId: string;
  mark: "open_order" | "skip";
}

const VALID_MARKS = ["open_order", "skip"];

function validateInput(input: unknown): MarkSignalInput {
  if (!input || typeof input !== "object") throw new Error("Invalid input: expected an object");
  const obj = input as Record<string, unknown>;
  if (!obj.orderId || typeof obj.orderId !== "string") throw new Error("Invalid input: orderId is required and must be a string");
  const mark = typeof obj.mark === "string" ? obj.mark.toLowerCase() : "";
  if (!VALID_MARKS.includes(mark)) throw new Error(`Invalid mark: "${obj.mark}". Must be "open_order" or "skip"`);
  return { orderId: obj.orderId as string, mark: mark as "open_order" | "skip" };
}

export async function executeMarkSignal(input: unknown, authToken?: string): Promise<string> {
  const params = validateInput(input);
  const url = `${API_BASE}${MARK_ENDPOINT}`;

  const body = { orderId: params.orderId, mark: params.mark };
  apiLog("SignalMark", `REQ PUT ${url} ${JSON.stringify(body)}`);

  const response = await fetch(url, {
    method: "PUT",
    headers: {
      ...buildServiceAuthHeaders({}, authToken),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Signal Mark API error: ${response.status} - ${truncate(text)} — ${url}`);
  apiLog("SignalMark", `OK PUT ${url} → ${response.status} ${truncate(text)}`);
  return text;
}
