import { AgentPublishModel } from "../../models/AgentPublish.js";
import { IntegrationModel } from "../../models/Integration.js";
import { decryptConfig } from "../../common/crypto.js";
import { config } from "../../config/index.js";
import { createError } from "../../common/errors.js";
import { getModelsDb } from "./modelsDb.js";

function toConfigObject(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export interface AgentPublishConfig {
  ownerId: string;
  systemPrompt: string;
  model: string;
  temperature: number;
  maxTokens: number;
  apiKey: string;
  baseUrl: string;
  integrationId: string;
  reasoningEffort?: string;
  tools: string[];
  allowed: string[];
}

export async function getAgentPublish(promptId: string): Promise<AgentPublishConfig | null> {
  const doc = await AgentPublishModel.findOne({ promptId } as any).sort({ _v: -1 }).lean();
  if (!doc) return null;

  const integration = await IntegrationModel.findById(doc.integrationId).lean();
  if (!integration) {
    throw createError(`Integration not found for agent publish ${promptId}`, 404);
  }

  const decryptedConfig: any = decryptConfig(toConfigObject(integration.config), config.aesSecret);

  const providerId: string = decryptedConfig.PROVIDER_ID || integration.provider?.replace(/^aimodels-/, "") || "openrouter";
  const apiKey: string = decryptedConfig.SECRET_API_KEY || decryptedConfig.SECRET_KEY || "";
  const model: string = doc.model || "minimax/minimax-m2.5";
  const temperature: number = doc.temperature ?? 0.7;
  const maxTokens: number = doc.maxEntries || 8192;
  const reasoningEffort: string | undefined = doc.reasoningEffort || undefined;

  let baseUrl = decryptedConfig.URL
    ? decryptedConfig.URL.replace(/\/+$/, "")
    : "https://openrouter.ai/api/v1";

  if (!decryptedConfig.URL) {
    try {
      const modelsDb = await getModelsDb();
      const entry = modelsDb[providerId];
      if (entry?.api) {
        baseUrl = entry.api.replace(/\/+$/, "");
      }
    } catch {}
  }

  return {
    ownerId: String(doc.ownerId),
    systemPrompt: doc.systemPrompt,
    model,
    temperature,
    maxTokens,
    apiKey,
    baseUrl,
    integrationId: doc.integrationId,
    reasoningEffort,
    tools: doc.tools || [],
    allowed: doc.allowed || ["prompt"],
  };
}
