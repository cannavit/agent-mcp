import { getModelsDb } from "./modelsDb.js";
import { getChatSettingByPlayground } from "../../services/integration.service.js";

export interface ProviderModel {
  baseUrl: string;
  model: string;
  apiKey: string;
  temperature: number;
  maxTokens: number;
  reasoningEffort?: string;
  tools: string[];
}

function parseProviderId(provider: string): string {
  const match = provider.match(/^aimodels-(.+)$/);
  return match ? match[1] : provider;
}

export async function getPlaygroundProviderModel(
  playgroundId: string,
  _authToken: string,
): Promise<ProviderModel> {
  console.error(`[PlaygroundProvider] Fetching playground: ${playgroundId}`);

  const data: any = await getChatSettingByPlayground(playgroundId, null);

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

  const tools: string[] = data.tools || [];

  const result: ProviderModel = { baseUrl, model, apiKey, temperature, maxTokens, reasoningEffort, tools };
  console.error(`[PlaygroundProvider] Resolved: provider=${provider} model=${model} baseUrl=${baseUrl}`);
  return { ...result };
}
