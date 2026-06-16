import { config } from "../config/index.js";
import { getModelsDb, getModelMetaFromDb } from "./utils/modelsDb.js";
import { getReasoningModes } from "./utils/reasoningModes.js";

interface AvailableModelsQuery {
  integrationId: string;
  reasoning?: string;
  toolCall?: string;
  free?: string;
  structuredOutput?: string;
  excludeDeprecated?: string;
  search?: string;
}

interface ModelResponse {
  id: string;
  name: string;
  provider: string;
  reasoning: boolean;
  toolCall: boolean;
  structuredOutput: boolean;
  free: boolean;
  deprecated: boolean;
}

interface ProviderResponse {
  provider: string;
  api: string;
  modelProvider: string;
  models: ModelResponse[];
}

async function fetchModelsFromProvider(baseUrl: string, apiKey: string): Promise<string[]> {
  const modelsUrl = `${baseUrl.replace(/\/+$/, "")}/models`;
  const res = await fetch(modelsUrl, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Provider models API error: ${res.status} - ${errText}`);
  }
  const json: any = await res.json();
  const data = json.data || json;
  if (Array.isArray(data)) {
    return data.map((m: any) => m.id || m);
  }
  return [];
}

export async function handleAvailableModels(req: any, res: any): Promise<void> {
  const authToken = req.headers.authorization?.slice(7);
  if (!authToken) {
    res.status(401).json({ error: "Unauthorized", message: "Missing auth token" });
    return;
  }

  const {
    integrationId,
    reasoning: reasoningFilter,
    toolCall: toolCallFilter,
    free: freeFilter,
    structuredOutput: structuredOutputFilter,
    excludeDeprecated,
    search,
  } = req.query as AvailableModelsQuery;

  if (!integrationId?.trim()) {
    res.status(400).json({ error: "Bad Request", message: "integrationId is required" });
    return;
  }

  try {
    const intUrl = `${config.integrationApi.url}/api/integrations/${integrationId}`;
    const intRes = await fetch(intUrl, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!intRes.ok) {
      const errBody = await intRes.text();
      throw new Error(`Integration API error: ${intRes.status} - ${errBody}`);
    }
    const intJson: any = await intRes.json();
    const intData = intJson.data || intJson;

    const providerName: string = intData.provider || "aimodels-openrouter";
    const providerId: string = intData.config?.PROVIDER_ID || providerName.replace(/^aimodels-/, "") || "openrouter";
    const apiKey: string = intData.config?.SECRET_API_KEY;

    if (!apiKey) {
      res.status(400).json({ error: "Bad Request", message: "No SECRET_API_KEY found in integration" });
      return;
    }

    const modelsDb = await getModelsDb();
    const providerEntry = modelsDb[providerId];
    const baseUrl = providerEntry?.api?.replace(/\/+$/, "") || "https://openrouter.ai/api/v1";

    let modelIds: string[];
    try {
      modelIds = await fetchModelsFromProvider(baseUrl, apiKey);
    } catch (err: any) {
      res.status(502).json({ error: "Bad Gateway", message: `Failed to fetch models from provider: ${err.message}` });
      return;
    }

    const models: ModelResponse[] = [];

    for (const modelId of modelIds) {
      let meta = getModelMetaFromDb(modelsDb, modelId);
      if (!meta) {
        const modes = getReasoningModes(modelId);
        meta = {
          id: modelId,
          name: modelId,
          reasoning: !!modes,
          tool_call: true,
          structured_output: false,
          deprecated: false,
        };
      }

      const isFree = meta.cost?.input === 0 && meta.cost?.output === 0;
      const isDeprecated = !!meta.deprecated;

      if (excludeDeprecated === "true" && isDeprecated) continue;

      if (reasoningFilter !== undefined) {
        const wantReasoning = reasoningFilter === "true";
        if (meta.reasoning !== wantReasoning) continue;
      }
      if (toolCallFilter !== undefined) {
        const wantToolCall = toolCallFilter === "true";
        if (meta.tool_call !== wantToolCall) continue;
      }
      if (structuredOutputFilter !== undefined) {
        const wantStructured = structuredOutputFilter === "true";
        if (meta.structured_output !== wantStructured) continue;
      }
      if (freeFilter !== undefined) {
        const wantFree = freeFilter === "true";
        if (isFree !== wantFree) continue;
      }

      if (search?.trim()) {
        const searchLower = search.toLowerCase();
        const idMatch = modelId.toLowerCase().includes(searchLower);
        const nameMatch = meta.name?.toLowerCase().includes(searchLower);
        if (!idMatch && !nameMatch) continue;
      }

      models.push({
        id: modelId,
        name: meta.name || modelId,
        provider: providerName,
        reasoning: meta.reasoning || false,
        toolCall: meta.tool_call || false,
        structuredOutput: meta.structured_output || false,
        free: isFree,
        deprecated: isDeprecated,
      });
    }

    const responseData: ProviderResponse = {
      provider: providerName,
      api: baseUrl,
      modelProvider: "provider",
      models,
    };

    res.json({ success: true, data: [responseData] });
  } catch (error: any) {
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal Error", message: error.message });
    }
  }
}
