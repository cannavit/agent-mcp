const MODELS_DEV_URL = 'https://models.dev/api.json';
const CACHE_TTL_MS = 300000;

interface CacheData {
  data: ModelsDevResponse | null;
  timestamp: number;
}

const cache: CacheData = { data: null, timestamp: 0 };

export interface ModelsDevModelData {
  id: string;
  name?: string;
  family?: string;
  reasoning?: boolean;
  tool_call?: boolean;
  structured_output?: boolean;
  cost?: { input: number; output: number; cache_read?: number };
  limit?: { context: number; output: number };
}

export interface ModelsDevProviderData {
  id: string;
  name?: string;
  api: string;
  models: Record<string, ModelsDevModelData>;
}

export interface ModelsDevResponse {
  [provider: string]: ModelsDevProviderData;
}

export interface EnrichedModelInfo {
  id: string;
  name: string;
  provider: string;
  family?: string;
  reasoning?: boolean;
  toolCall?: boolean;
  structuredOutput?: boolean;
  cost?: { input: number; output: number; cacheRead?: number };
  contextLimit?: number;
  outputLimit?: number;
}

export function normalizeProviderName(name: string): string {
  return name.toLowerCase().replace(/-/g, '').replace(/nim$/, '').trim();
}

export function getModelsDevProviderKey(normalizedName: string): string | null {
  const providerMapping: Record<string, string[]> = {
    nvidia: ['nvidia', 'nvidia-nim', 'aimodelsnvidia'],
    openrouter: ['openrouter', 'openrouterai', 'aimodelsopenrouter'],
    anthropic: ['anthropic'],
    openai: ['openai', 'openaiapi'],
    google: ['google', 'google-vertex', 'googlevertex'],
    mistral: ['mistral'],
    deepseek: ['deepseek', 'deepseekai'],
    fireworks: ['fireworks', 'fireworksai'],
    groq: ['groq'],
    perplexity: ['perplexity'],
    xai: ['xai', 'xaiapi', 'grok'],
    azure: ['azure', 'azureopenai'],
    huggingface: ['huggingface', 'huggingfacehub'],
    minimax: ['minimax'],
    moonshotai: ['moonshot', 'moonshotai', 'kimi'],
    zhipuai: ['zhipuai', 'zhipu'],
    opencode: ['opencode'],
    vllm: ['vllm', 'vllmendpoint'],
    llamacpp: ['llamacpp', 'llamacppserver', 'llama'],
  };

  for (const [key, aliases] of Object.entries(providerMapping)) {
    if (aliases.includes(normalizedName)) return key;
  }
  return null;
}

export async function fetchModelsDevData(): Promise<ModelsDevResponse> {
  if (cache.data && Date.now() - cache.timestamp < CACHE_TTL_MS) {
    return cache.data;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(MODELS_DEV_URL, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Failed to fetch models.dev: ${response.status}`);
    const data = await response.json() as ModelsDevResponse;
    cache.data = data;
    cache.timestamp = Date.now();
    return data;
  } catch (error) {
    if (cache.data) return cache.data;
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export function getProviderApiUrl(data: ModelsDevResponse, provider: string): string | null {
  const key = getModelsDevProviderKey(normalizeProviderName(provider));
  if (!key || !data[key]) return null;
  return data[key].api;
}

export function getAvailableProviders(data: ModelsDevResponse): string[] {
  return Object.keys(data);
}

export function clearModelsDevCache(): void {
  cache.data = null;
  cache.timestamp = 0;
}
