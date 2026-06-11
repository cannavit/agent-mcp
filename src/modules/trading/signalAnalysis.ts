import { decodeJwt } from "jose";
import { buildServiceAuthHeaders } from "../../services/api.js";
import { apiLog, truncate } from "../../services/logger.js";
import { config } from "../../config/index.js";

const API_BASE = config.portfolioApi.url;
const ANALYSIS_ENDPOINT = "/context/v2/pool-signal/analysis";

export interface SaveAnalysisInput {
  orderId: string;
  suggestion: "OPEN_ORDER" | "SKIP";
  confidence: number;
  justification: string;
  model?: string;
  portfolioId?: string;
}

function getOwnerIdFromToken(token?: string): string {
  if (!token) return "";
  try {
    const payload = decodeJwt(token);
    return (payload?.sub as string) || "";
  } catch {
    return "";
  }
}

function validateInput(input: unknown): SaveAnalysisInput & { ownerId: string } {
  if (!input || typeof input !== "object") throw new Error("Invalid input: expected an object");
  const obj = input as Record<string, unknown>;
  if (!obj.orderId || typeof obj.orderId !== "string") throw new Error("Invalid input: orderId is required and must be a string");
  const suggestion = typeof obj.suggestion === "string" ? obj.suggestion.toUpperCase() : "";
  if (!["OPEN_ORDER", "SKIP"].includes(suggestion)) throw new Error(`Invalid suggestion: "${obj.suggestion}". Must be "OPEN_ORDER" or "SKIP"`);
  const confidence = Number(obj.confidence);
  if (isNaN(confidence) || confidence < 0 || confidence > 1) throw new Error("Invalid input: confidence must be a number between 0 and 1");
  if (!obj.justification || typeof obj.justification !== "string") throw new Error("Invalid input: justification is required and must be a string");

  return {
    orderId: obj.orderId as string,
    suggestion: suggestion as "OPEN_ORDER" | "SKIP",
    confidence,
    justification: obj.justification as string,
    model: obj.model as string | undefined,
    portfolioId: obj.portfolioId as string | undefined,
    ownerId: getOwnerIdFromToken(obj.authToken as string | undefined),
  };
}

export async function executeSaveSignalAnalysis(input: unknown, authToken?: string): Promise<string> {
  const params = validateInput(input);
  const url = `${API_BASE}${ANALYSIS_ENDPOINT}?keepHistory=5`;

  const body: Record<string, unknown> = {
    orderId: params.orderId,
    model: params.model || "minimax/minimax-m2.5",
    confidence: params.confidence,
    justification: params.justification,
    sugestion: params.suggestion.toLowerCase(),
    porfolioId: params.portfolioId || "",
    ownerId: getOwnerIdFromToken(authToken),
  };

  apiLog("SignalAnalysis", `REQ POST ${url} ${JSON.stringify(body)}`);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      ...buildServiceAuthHeaders({}, authToken),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const text = await response.text();
  if (!response.ok) throw new Error(`Signal Analysis API error: ${response.status} - ${truncate(text)} — ${url}`);
  apiLog("SignalAnalysis", `OK POST ${url} → ${response.status} ${truncate(text)}`);
  return text;
}
