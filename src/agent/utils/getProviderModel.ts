import { config } from "../../config/index.js";
import { getModelsDb } from "./modelsDb.js";

export interface ProviderModel {
  baseUrl: string;
  model: string;
  apiKey: string;
  temperature: number;
  maxTokens: number;
  reasoningEffort?: string;
}

const CACHE_TTL = 5 * 60 * 1000;
const MAX_RETRIES = 3;

interface CacheEntry {
  data: ProviderModel;
  expiresAt: number;
}
const providerCache = new Map<string, CacheEntry>();

function parseProviderId(provider: string): string {
  const match = provider.match(/^aimodels-(.+)$/);
  return match ? match[1] : provider;
}

async function fetchWithRetry(url: string, options: RequestInit, retries = MAX_RETRIES): Promise<Response> {
  const startTime = Date.now();
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, options);
      if (res.ok || res.status !== 429) {
        if (attempt > 0) {
          console.error(`[ProviderModel] 429 resolved after ${attempt} retry/ries (${Date.now() - startTime}ms total)`);
        }
        return res;
      }
      if (attempt < retries) {
        const delay = Math.min(1000 * 2 ** attempt, 8000);
        console.error(`[ProviderModel] ❌ 429 Too Many Requests — attempt ${attempt + 1}/${retries} failed for ${url} — retrying in ${delay}ms`);
        await new Promise((r) => setTimeout(r, delay));
      } else {
        console.error(`[ProviderModel] ❌ 429 persisted after ${retries} retries (${Date.now() - startTime}ms). Performing one final attempt...`);
      }
    } catch (err: any) {
      console.error(`[ProviderModel] 💥 Network error for ${url}: ${err.message}`);
      throw new Error(`Cannot reach ${url} — ${err.message}`);
    }
  }
  const finalRes = await fetch(url, options);
  if (!finalRes.ok) {
    console.error(`[ProviderModel] ☠️ Final attempt also failed: ${finalRes.status} ${finalRes.statusText} after ${Date.now() - startTime}ms`);
  }
  return finalRes;
}

export async function getPlaygroundProviderModel(
  playgroundId: string,
  authToken: string,
): Promise<ProviderModel> {
  const url = `${config.integrationApi.url}/api/integration/v1/chat-setting/playground?playgroundId=${encodeURIComponent(playgroundId)}`;
  console.error(`[PlaygroundProvider] Fetching chat-setting from: ${url}`);

  const response = await fetchWithRetry(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${authToken}`,
    },
  });

  if (!response.ok) {
    const errBody = await response.text();
    if (response.status === 404) {
      throw new Error(
        `No playground config found for playgroundId "${playgroundId}".`
      );
    }
    throw new Error(`Integration API error: ${response.status} - ${errBody}`);
  }

  const json = await response.json();
  const data = json.data || json;

  const provider: string = data.provider || "aimodels-openrouter";
  const providerId: string = data.config?.PROVIDER_ID || parseProviderId(provider);
  const model: string = data.model || "minimax/minimax-m2.5";
  const apiKey: string = data.config?.SECRET_API_KEY || data.config?.SECRET_KEY || "";
  const temperature: number = data.temperature ?? 0.7;
  const maxTokens: number = data.maxTokens ?? 8192;
  const reasoningEffort: string | undefined = data.reasoningEffort || undefined;

  let baseUrl = data.config?.URL
    ? data.config.URL.replace(/\/+$/, "")
    : "https://openrouter.ai/api/v1";

  if (!data.config?.URL) {
    try {
      const modelsDb = await getModelsDb();
      const entry = modelsDb[providerId];
      if (entry?.api) {
        baseUrl = entry.api.replace(/\/+$/, "");
      }
    } catch {}
  }

  const result: ProviderModel = { baseUrl, model, apiKey, temperature, maxTokens, reasoningEffort };
  console.error(`[PlaygroundProvider] Resolved: provider=${provider} model=${model} baseUrl=${baseUrl}`);
  return { ...result };
}

export async function getProviderModel(
  portfolioId: string,
  authToken: string,
): Promise<ProviderModel> {
  const cached = providerCache.get(portfolioId);
  if (cached && cached.expiresAt > Date.now()) {
    console.error(`[ProviderModel] Cache hit for ${portfolioId}`);
    return { ...cached.data };
  }

  const url = `${config.integrationApi.url}/api/integration/v1/chat-setting?portfolioId=${encodeURIComponent(portfolioId)}`;
  console.error(`[ProviderModel] Fetching chat-setting from: ${url}`);

  const response = await fetchWithRetry(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${authToken}`,
    },
  });

  if (!response.ok) {
    const errBody = await response.text();
    if (response.status === 404) {
      throw new Error(
        `No AI integration configured for portfolio "${portfolioId}". ` +
        "Configure a chat-setting (AI provider + API key) in the integration API first, " +
        "or use a portfolio that has one."
      );
    }
    throw new Error(`Integration API error: ${response.status} - ${errBody}`);
  }

  const json = await response.json();
  const data = json.data || json;

  const provider: string = data.provider || "aimodels-openrouter";
  const providerId: string = data.config?.PROVIDER_ID || parseProviderId(provider);
  const model: string = data.model || "minimax/minimax-m2.5";
  const apiKey: string = data.config?.SECRET_API_KEY || data.config?.SECRET_KEY || "";
  const temperature: number = data.temperature ?? 0.7;
  const maxTokens: number = data.maxTokens ?? 8192;
  const reasoningEffort: string | undefined = data.reasoningEffort || undefined;

  let baseUrl = data.config?.URL
    ? data.config.URL.replace(/\/+$/, "")
    : "https://openrouter.ai/api/v1";

  if (!data.config?.URL) {
    try {
      const modelsDb = await getModelsDb();
      const entry = modelsDb[providerId];
      if (entry?.api) {
        baseUrl = entry.api.replace(/\/+$/, "");
      }
    } catch {}
  }

  const result: ProviderModel = { baseUrl, model, apiKey, temperature, maxTokens, reasoningEffort };

  providerCache.set(portfolioId, { data: result, expiresAt: Date.now() + CACHE_TTL });
  console.error(`[ProviderModel] Cached for ${portfolioId} (${CACHE_TTL / 1000}s TTL). provider=${provider} model=${model} baseUrl=${baseUrl}`);
  return { ...result };
}
