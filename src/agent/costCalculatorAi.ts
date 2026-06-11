export interface CostResult {
  tokenInput: number;
  tokenOutput: number;
  costInput: number;
  costOutput: number;
  costTotal: number;
}

import { fetchPricingDb } from "./utils/modelsDb.js";

function normalizeModelId(model: string): string {
  return model.replace(/:free$/, "").trim();
}

export async function calculateTokenCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
): Promise<CostResult> {
  const normalized = normalizeModelId(model);
  const pricingDb = await fetchPricingDb();
  const pricing = pricingDb[normalized] ?? { input: 0.5, output: 1.5 };

  const costInput = (inputTokens / 1_000_000) * pricing.input;
  const costOutput = (outputTokens / 1_000_000) * pricing.output;

  return {
    tokenInput: inputTokens,
    tokenOutput: outputTokens,
    costInput,
    costOutput,
    costTotal: costInput + costOutput,
  };
}

export function formatCost(cost: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(cost);
}
