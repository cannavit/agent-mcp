import { Router, Request, Response, NextFunction } from "express";
import security from "../auth/security.js";
import {
  createIntegration,
  listIntegrations,
  getIntegration,
  updateIntegration,
  deleteIntegration,
  getChatSettingByPlayground,
  upsertPlaygroundSetting,
  deletePlaygroundSetting,
} from "../services/integration.service.js";
import { createChatSetting, getChatSetting, getChatSettingById, updateChatSettingById, deleteChatSettingById, listChatSettings, loadPlaygroundMemory } from "../memory/index.js";
import { fetchModelsDevData } from "../agent/utils/modelsDev.js";
import { getCachedProviderModels, setCachedProviderModels } from "../services/providerModels.service.js";
import { getReasoningModes } from "../agent/utils/reasoningModes.js";
import { getAllToolDefinitions, toolCategories } from "../mcp-tools/tools/index.js";

const router = Router();

function getOwnerId(req: Request): string | null {
  return req.auth?.userId || null;
}

function mapDoc(doc: any) {
  if (!doc) return doc;
  const { _id, ...rest } = doc;
  return { id: _id, ...rest };
}

function mapDocs(docs: any[]) {
  return docs.map(mapDoc);
}

// ── Chat Settings (without portfolioId) ────────────────────────────────

async function handleGetChatSetting(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.query.id as string;
    const integrationId = req.query.integrationId as string;
    const playgroundId = req.query.playgroundId as string;

    if (id) {
      const doc = await getChatSettingById(id);
      if (!doc) {
        res.status(404).json({ success: false, error: "Chat setting not found" });
        return;
      }
      res.json({ success: true, data: mapDoc(doc) });
      return;
    }

    if (playgroundId) {
      const doc = await getChatSetting(playgroundId);
      if (!doc) {
        res.status(404).json({ success: false, error: "Chat setting not found" });
        return;
      }
      res.json({ success: true, data: mapDoc(doc) });
      return;
    }

    if (!integrationId) {
      res.status(400).json({ success: false, error: "id, integrationId or playgroundId query parameter is required" });
      return;
    }
    const ownerId = getOwnerId(req);
    const result = await getIntegration(integrationId, ownerId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleUpsertChatSetting(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.query.id as string;
    const integrationId = req.query.integrationId as string;
    const playgroundId = req.query.playgroundId as string;

    if (id) {
      const data = req.body || {};
      const doc = await updateChatSettingById(id, {
        name: data.name,
        mark: data.mark || "chat",
        ownerId: getOwnerId(req) || "",
        promptId: data.promptId,
      });
      if (!doc) {
        res.status(404).json({ success: false, error: "Chat setting not found" });
        return;
      }
      res.json({ success: true, data: mapDoc(doc) });
      return;
    }

    if (playgroundId) {
      const data = req.body || {};
      await createChatSetting(playgroundId, {
        ownerId: getOwnerId(req) || "",
        mark: data.mark || req.query.mark as string || "chat",
        name: data.name || "",
      });
      res.json({ success: true, data: { playgroundId } });
      return;
    }

    if (!integrationId) {
      res.status(400).json({ success: false, error: "id, integrationId or playgroundId query parameter is required" });
      return;
    }
    const ownerId = getOwnerId(req);
    const result = await updateIntegration(integrationId, ownerId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleDeleteChatSetting(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.query.id as string;
    const integrationId = req.query.integrationId as string;
    const playgroundId = req.query.playgroundId as string;

    if (id) {
      const deleted = await deleteChatSettingById(id);
      if (!deleted) {
        res.status(404).json({ success: false, error: "Chat setting not found" });
        return;
      }
      res.json({ success: true });
      return;
    }

    if (playgroundId) {
      const { AgentMemoryPlayground } = await import("../memory/index.js");
      await AgentMemoryPlayground.deleteOne({ playgroundId });
      res.json({ success: true });
      return;
    }

    if (!integrationId) {
      res.status(400).json({ success: false, error: "id, integrationId or playgroundId query parameter is required" });
      return;
    }
    const ownerId = getOwnerId(req);
    await deleteIntegration(integrationId, ownerId);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

async function handleCreateChatSetting(req: Request, res: Response, next: NextFunction) {
  try {
    const ownerId = getOwnerId(req) || "";
    const mark = (req.query.mark as string) || req.body.mark || "chat";
    const { name, playgroundId, promptId } = req.body || {};

    if (!playgroundId) {
      res.status(400).json({ success: false, error: "playgroundId is required in body" });
      return;
    }

    const doc = await createChatSetting(playgroundId, { ownerId, mark, name: name || "", promptId });
    res.status(201).json({ success: true, data: mapDoc(doc) });
  } catch (err) {
    next(err);
  }
}

async function handleListChatSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const ownerId = getOwnerId(req) || "";
    const mark = (req.query.mark as string) || "chat";
    const result = await listChatSettings(ownerId, mark);
    res.json({ success: true, data: mapDocs(result) });
  } catch (err) {
    next(err);
  }
}

// ── Playground Settings ──────────────────────────────────────────────

async function handleGetPlaygroundSetting(req: Request, res: Response, next: NextFunction) {
  try {
    const playgroundId = req.query.playgroundId as string;
    if (!playgroundId) {
      res.status(400).json({ success: false, error: "playgroundId query parameter is required" });
      return;
    }
    const ownerId = getOwnerId(req);
    const result = await getChatSettingByPlayground(playgroundId, ownerId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleUpsertPlaygroundSetting(req: Request, res: Response, next: NextFunction) {
  try {
    const playgroundId = req.query.playgroundId as string;
    if (!playgroundId) {
      res.status(400).json({ success: false, error: "playgroundId query parameter is required" });
      return;
    }
    const ownerId = getOwnerId(req);
    const result = await upsertPlaygroundSetting(playgroundId, ownerId || "", req.body);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleDeletePlaygroundSetting(req: Request, res: Response, next: NextFunction) {
  try {
    const playgroundId = req.query.playgroundId as string;
    if (!playgroundId) {
      res.status(400).json({ success: false, error: "playgroundId query parameter is required" });
      return;
    }
    const ownerId = getOwnerId(req);
    await deletePlaygroundSetting(playgroundId, ownerId || "");
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

// ── Integrations CRUD ──────────────────────────────────────────────────

async function handleListIntegrations(req: Request, res: Response, next: NextFunction) {
  try {
    const ownerId = getOwnerId(req);
    const type = req.query.type as string | undefined;
    const result = await listIntegrations(ownerId as any, type);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleCreateIntegration(req: Request, res: Response, next: NextFunction) {
  try {
    const ownerId = getOwnerId(req);
    const result = await createIntegration(ownerId || "", req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleGetIntegration(req: Request, res: Response, next: NextFunction) {
  try {
    const ownerId = getOwnerId(req);
    const id = req.params.id as string;
    const result = await getIntegration(id, ownerId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleUpdateIntegration(req: Request, res: Response, next: NextFunction) {
  try {
    const ownerId = getOwnerId(req);
    const id = req.params.id as string;
    const result = await updateIntegration(id, ownerId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleDeleteIntegration(req: Request, res: Response, next: NextFunction) {
  try {
    const ownerId = getOwnerId(req);
    const id = req.params.id as string;
    await deleteIntegration(id, ownerId);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

// ── V1 Routes ───────────────────────────────────────────────────────────

router.get("/v1/chat-settings", security.unifiedAuth, handleListChatSettings);
router.get("/v1/chat-setting", security.unifiedAuth, handleGetChatSetting);
router.post("/v1/chat-setting", security.unifiedAuth, handleCreateChatSetting);
router.put("/v1/chat-setting", security.unifiedAuth, handleUpsertChatSetting);
router.delete("/v1/chat-setting", security.unifiedAuth, handleDeleteChatSetting);

router.get("/v1/chat-setting/playground", security.unifiedAuth, handleGetPlaygroundSetting);
router.put("/v1/chat-setting/playground", security.unifiedAuth, handleUpsertPlaygroundSetting);
router.delete("/v1/chat-setting/playground", security.unifiedAuth, handleDeletePlaygroundSetting);

router.get("/v1/integrations", handleListIntegrations);
router.post("/v1/integrations", handleCreateIntegration);
router.get("/v1/integrations/:id", handleGetIntegration);
router.put("/v1/integrations/:id", handleUpdateIntegration);
router.delete("/v1/integrations/:id", handleDeleteIntegration);

// ── Legacy API Compatibility Routes ─────────────────────────────────────
// Migrated from auth-integrations (port 4020 → port 5010)

router.get("/api/integration/v1/chat-setting/playground", security.unifiedAuth, handleGetPlaygroundSetting);
router.put("/api/integration/v1/chat-setting/playground", security.unifiedAuth, handleUpsertPlaygroundSetting);
router.delete("/api/integration/v1/chat-setting/playground", security.unifiedAuth, handleDeletePlaygroundSetting);

router.get("/api/integrations", handleListIntegrations);
router.post("/api/integrations", handleCreateIntegration);
router.get("/api/integrations/:id", handleGetIntegration);
router.put("/api/integrations/:id", handleUpdateIntegration);
router.delete("/api/integrations/:id", handleDeleteIntegration);

// ── Agent Flow / Available Models ─────────────────────────────────────

async function getProviderIntegrationData(integrationId: string, ownerId: string | null) {
  const integration = await getIntegration(integrationId, ownerId);
  const config = integration.config as Record<string, unknown>;
  return {
    integrationId,
    ownerId,
    provider: integration.provider,
    api: (config.API as string) || (config.URL as string) || "",
    url: config.URL as string | undefined,
    providerId: config.PROVIDER_ID as string | undefined,
    apiKey: config.SECRET_API_KEY as string | undefined,
  };
}

async function handleAvailableModels(req: Request, res: Response, next: NextFunction) {
  try {
    const integrationId = req.query.integrationId as string;
    if (!integrationId) {
      res.status(400).json({ success: false, error: "integrationId is required" });
      return;
    }

    const ownerId = getOwnerId(req);
    const providerIntegration = await getProviderIntegrationData(integrationId, ownerId);

    const filters = {
      reasoning: req.query.reasoning === "true",
      toolCall: req.query.toolCall === "true",
      structuredOutput: req.query.structuredOutput === "true",
      free: req.query.free === "true",
      excludeDeprecated: req.query.excludeDeprecated !== "false",
      search: (req.query.search as string) || undefined,
    };

    const { api, url, providerId, provider, apiKey } = providerIntegration;
    const targetApi = api || url || "";

    let results: any[] = [];
    let providerApiReturnedModels = false;

    if (providerId || api) {
      const cached = await getCachedProviderModels(integrationId);
      let providerModels: any[] | null = null;

      if (!cached) {
        providerModels = await fetchModelsFromProviderApi(targetApi || api, provider, apiKey);
      }

      const modelsData = cached ? cached.models : (providerModels?.[0]?.models || []);

      if (modelsData.length > 0) {
        providerApiReturnedModels = true;
        const models = [...modelsData];

        try {
          const modelsDevData = await fetchModelsDevData();
          const metaMap = new Map<string, any>();

          for (const providerEntry of Object.values(modelsDevData)) {
            for (const [modelId, modelData] of Object.entries(providerEntry.models)) {
              const isFree = (modelData.cost?.input === 0 && modelData.cost?.output === 0);
              metaMap.set(modelId, {
                cost: modelData.cost ? { input: modelData.cost.input, output: modelData.cost.output, cacheRead: modelData.cost.cache_read } : undefined,
                free: isFree,
                reasoning: modelData.reasoning,
                toolCall: modelData.tool_call,
                structuredOutput: modelData.structured_output,
                family: modelData.family,
                contextLimit: modelData.limit?.context,
                outputLimit: modelData.limit?.output,
              });
            }
          }

          for (const model of models) {
            const meta = metaMap.get(model.id);
            if (meta) {
              if (meta.cost) model.cost = meta.cost;
              model.free = meta.free;
              if (meta.reasoning !== undefined) model.reasoning = meta.reasoning;
              if (meta.toolCall !== undefined) model.toolCall = meta.toolCall;
              if (meta.structuredOutput !== undefined) model.structuredOutput = meta.structuredOutput;
              if (meta.family) model.family = meta.family;
              if (meta.contextLimit) model.contextLimit = meta.contextLimit;
              if (meta.outputLimit) model.outputLimit = meta.outputLimit;
            } else {
              if (!model.reasoning) {
                const modes = getReasoningModes(model.id);
                if (modes) model.reasoning = true;
              }
              if (!model.toolCall) {
                model.toolCall = true;
              }
            }
          }
        } catch (err) {
          console.error("[ERROR] Failed to enrich models:", err);
        }

        if (!cached && models.length > 0) {
          setCachedProviderModels(integrationId, ownerId || "", provider, providerModels?.[0]?.api || null, models)
            .catch((err) => console.error("[ERROR] Failed to cache models:", err));
        }

        const filteredModels = models.filter((model: any) => {
          if (filters.reasoning && !model.reasoning) return false;
          if (filters.toolCall && !model.toolCall) return false;
          if (filters.structuredOutput && !model.structuredOutput) return false;
          if (filters.excludeDeprecated && model.deprecated) return false;
          if (filters.search) {
            const q = filters.search.toLowerCase();
            if (!model.id?.toLowerCase().includes(q) && !model.name?.toLowerCase().includes(q)) return false;
          }
          return true;
        });

        const providerApiUrl = providerModels?.[0]?.api || "";

        results.push({
          provider,
          api: providerApiUrl,
          modelProvider: "provider",
          models: filteredModels,
        });
      }
    }

    if (!providerApiReturnedModels) {
      results = results.filter((r) => r.models.length > 0);
    }

    res.json({ success: true, data: results });
  } catch (err) {
    next(err);
  }
}

router.get("/available-models", handleAvailableModels);
router.get("/api/agent-flow/available-models", handleAvailableModels);

async function fetchModelsFromProviderApi(apiUrl: string, provider: string, apiKey?: string) {
  try {
    const normalizedApiUrl = apiUrl.replace(/\/$/, "");
    let modelsUrl: string;
    const isOpenRouter = normalizedApiUrl.includes("openrouter.ai");

    if (isOpenRouter) {
      modelsUrl = `${normalizedApiUrl}/models`;
    } else if (normalizedApiUrl.endsWith("/v1")) {
      modelsUrl = `${normalizedApiUrl}/models`;
    } else {
      modelsUrl = `${normalizedApiUrl}/v1/models`;
    }

    const headers: Record<string, string> = { Accept: "application/json" };
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

    const response = await fetch(modelsUrl, { headers });
    if (!response.ok) return null;

    const data = await response.json();

    if (isOpenRouter) {
      return parseOpenRouterModels(data, normalizedApiUrl);
    }

    return parseGenericModels(data, provider, normalizedApiUrl);
  } catch (err) {
    console.error("[ERROR] fetchModelsFromProviderApi:", err);
    return null;
  }
}

function parseOpenRouterModels(data: any, apiUrl: string) {
  const dataArray = data.data;
  if (!Array.isArray(dataArray)) return null;

  const models = dataArray.map((model: any) => ({
    id: model.id,
    name: model.name || model.id,
    provider: "openrouter",
    reasoning: false,
    toolCall: model.supported_parameters?.includes("tools") || model.supported_parameters?.includes("tool_choice"),
    structuredOutput: model.supported_parameters?.includes("structured_outputs"),
    cost: model.pricing ? { input: parseFloat(model.pricing.prompt) || 0, output: parseFloat(model.pricing.completion) || 0 } : undefined,
    contextLimit: model.top_provider?.context_length,
    outputLimit: model.top_provider?.max_completion_tokens,
    free: false,
    deprecated: false,
    providerMetadata: model,
  }));

  return [{ provider: "openrouter", api: apiUrl, models }];
}

function parseGenericModels(data: any, provider: string, apiUrl: string) {
  const dataArray = data.data || data.models || data;
  if (!Array.isArray(dataArray)) return null;

  const models = dataArray
    .map((model: any) => ({
      id: model.id || model.model_id || "",
      name: model.name || model.id || "",
      provider,
      reasoning: !!getReasoningModes(model.id || model.model_id || ""),
      toolCall: !!(model.tools || model.tool_call),
      structuredOutput: !!model.structured_outputs,
      cost: undefined,
      contextLimit: model.context_length,
      outputLimit: model.max_completion_tokens,
      free: model.pricing?.prompt === "0" && model.pricing?.completion === "0",
      deprecated: !!model.deprecated,
      providerMetadata: model,
    }))
    .filter((m: any) => m.id);

  return [{ provider, api: apiUrl, models }];
}

router.get("/v1/mcp", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const allToolDefs = getAllToolDefinitions();
    const toolDefMap = new Map(allToolDefs.map((t) => [t.name, t]));

    const categories = Object.entries(toolCategories).map(([key, cat]) => {
      const tools = cat.tools
        .map((toolName: string) => {
          const def = toolDefMap.get(toolName);
          if (!def) return null;
          return {
            name: def.name,
            description: def.description,
            category: key,
            inputSchema: {
              type: def.inputSchema.type,
              properties: def.inputSchema.properties,
              required: def.inputSchema.required || [],
            },
          };
        })
        .filter((t): t is NonNullable<typeof t> => t !== null);
      return { name: key, label: cat.name, description: cat.description, tools };
    });

    const totalTools = categories.reduce((sum, cat) => sum + cat.tools.length, 0);

    res.json({
      success: true,
      data: categories,
      _metadata: { totalCategories: categories.length, totalTools },
    });
  } catch (err) {
    next(err);
  }
});

async function handleReasoning(req: Request, res: Response, next: NextFunction) {
  try {
    const modelId = req.query.model as string;
    if (!modelId) {
      res.status(400).json({ success: false, error: "model query parameter is required" });
      return;
    }
    const reasoningModes = getReasoningModes(modelId);
    res.json({ success: true, data: { model: modelId, reasoningModes } });
  } catch (err) {
    next(err);
  }
}

router.get("/v1/reasoning", handleReasoning);
router.get("/api/agent-flow/v1/reasoning", handleReasoning);

export default router;
