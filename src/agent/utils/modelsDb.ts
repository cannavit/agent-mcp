const MODELS_API_URL = "https://models.dev/api.json";
const CACHE_TTL = 5 * 60 * 1000;

export interface ModelMeta {
  id: string;
  name?: string;
  reasoning?: boolean;
  tool_call?: boolean;
  structured_output?: boolean;
  cost?: { input: number; output: number };
  deprecated?: boolean | string;
  modalities?: { input?: string[]; output?: string[] };
  free?: boolean;
}

export interface ProviderEntry {
  id: string;
  api: string;
  name: string;
  models?: Record<string, Record<string, any>>;
}

let cachedDb: Record<string, ProviderEntry> | null = null;
let cacheExpiresAt = 0;

export async function getModelsDb(): Promise<Record<string, ProviderEntry>> {
  if (cachedDb && Date.now() < cacheExpiresAt) return cachedDb;
  const res = await fetch(MODELS_API_URL);
  if (!res.ok) throw new Error(`Models DB error: ${res.status}`);
  const json: any = await res.json();
  cachedDb = json as Record<string, ProviderEntry>;
  cacheExpiresAt = Date.now() + CACHE_TTL;
  return cachedDb;
}

export async function getProviderApiUrl(providerId: string): Promise<string | undefined> {
  const db = await getModelsDb();
  return db[providerId]?.api?.replace(/\/+$/, "");
}

export function getModelMetaFromDb(db: Record<string, ProviderEntry>, modelId: string): ModelMeta | null {
  for (const provider of Object.values(db)) {
    if (provider.models?.[modelId]) {
      const m = provider.models[modelId] as any;
      return {
        id: modelId,
        name: m.name || m.id || modelId,
        reasoning: !!m.reasoning,
        tool_call: !!m.tool_call,
        structured_output: !!m.structured_output,
        cost: m.cost,
        deprecated: m.deprecated,
        modalities: m.modalities,
      };
    }
  }
  return null;
}

export async function fetchPricingDb(): Promise<Record<string, { input: number; output: number }>> {
  const pricing: Record<string, { input: number; output: number }> = {};
  try {
    const db = await getModelsDb();
    for (const provider of Object.values(db)) {
      if (!provider.models) continue;
      for (const [modelId, modelData] of Object.entries(provider.models) as any) {
        if (modelData?.cost?.input != null && modelData?.cost?.output != null) {
          pricing[modelId] = { input: modelData.cost.input, output: modelData.cost.output };
        }
      }
    }
  } catch {}
  return pricing;
}
