import { buildServiceAuthHeaders } from "../../services/api.js";
import { apiLog, truncate } from "../../services/logger.js";
import { config } from "../../config/index.js";

const API_BASE = config.portfolioApi.url;
const SIGNALS_ENDPOINT = "/context/v2/pool-signals";

export interface GetSignalPoolInput {
  tradeDate?: string;
  stages?: string;
  marks?: string;
  limit?: number;
  page?: number;
  toonize?: boolean;
  shortFormat?: boolean;
  mark?: string;
}

function validateInput(input: unknown): GetSignalPoolInput {
  if (!input || typeof input !== "object") throw new Error("Invalid input: expected an object");
  const obj = input as Record<string, unknown>;
  return {
    tradeDate: obj.tradeDate as string | undefined,
    stages: (obj.stages as string) || "production",
    marks: (obj.marks as string) || "bot",
    limit: (obj.limit as number) || 10,
    page: (obj.page as number) || 1,
    toonize: obj.toonize !== undefined ? Boolean(obj.toonize) : true,
    shortFormat: obj.shortFormat !== undefined ? Boolean(obj.shortFormat) : true,
    mark: (obj.mark as string) || "bot",
  };
}

export async function executeGetSignalPool(input?: unknown, authToken?: string): Promise<string> {
  const params = input ? validateInput(input) : {};
  const searchParams = new URLSearchParams();
  if (params.tradeDate) searchParams.set("tradeDate", params.tradeDate);
  searchParams.set("stages", params.stages || "production");
  searchParams.set("marks", params.marks || "bot");
  searchParams.set("limit", String(params.limit || 10));
  searchParams.set("page", String(params.page || 1));
  searchParams.set("toonize", String(params.toonize !== undefined ? params.toonize : true));
  searchParams.set("shortFormat", String(params.shortFormat !== undefined ? params.shortFormat : true));
  searchParams.set("mark", params.mark || "bot");
  const url = `${API_BASE}${SIGNALS_ENDPOINT}?${searchParams.toString()}`;
  apiLog("SignalPool", `REQ GET ${url}`);
  const response = await fetch(url, { method: "GET", headers: buildServiceAuthHeaders({}, authToken) });
  const text = await response.text();
  if (!response.ok) throw new Error(`Signal Pool API error: ${response.status} — ${url}`);
  apiLog("SignalPool", `OK GET ${url} → ${response.status} ${truncate(text)}`);
  return text;
}
