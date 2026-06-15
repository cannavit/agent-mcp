import mongoose from "mongoose";
import { config } from "../config/index.js";
import { decryptConfig, encryptConfig } from "../common/crypto.js";
import { createError } from "../common/errors.js";
import { AgentPlaygroundModel } from "../models/AgentPlayground.js";
import { IntegrationModel } from "../models/Integration.js";

function toConfigObject(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function inferTypeFromProvider(provider: string): "ai" | "broker" | "notification" | null {
  const p = provider.toLowerCase();
  if (
    p === "ai" || p.includes("ai") || p.includes("openai") || p.includes("anthropic") ||
    p.includes("nvidia") || p.includes("google") || p.includes("azure") ||
    p.includes("models") || p.includes("llm")
  ) return "ai";
  if (p === "alpaca" || p === "broker" || p.includes("broker")) return "broker";
  if (p === "telegram" || p === "notification" || p.includes("notification")) return "notification";
  return null;
}

export async function createIntegration(ownerId: string, input: any) {
  const configObj = toConfigObject(input.config);
  const encryptedConfig = encryptConfig(configObj, config.aesSecret);
  const type = input.type || inferTypeFromProvider(input.provider);

  const doc = await IntegrationModel.create({
    provider: input.provider,
    ownerId,
    config: encryptedConfig,
    name: (input.name as any) ?? null,
    type,
  });

  return {
    ...doc.toObject(),
    config: decryptConfig(toConfigObject(doc.config), config.aesSecret),
  };
}

export async function listIntegrations(ownerId: string | null, type?: string | null) {
  const filter: Record<string, unknown> = {};
  if (ownerId) filter.ownerId = ownerId;
  if (type) filter.type = type;

  const integrations = await IntegrationModel.find(filter).lean();
  return integrations.map((i) => ({
    ...i,
    config: decryptConfig(toConfigObject(i.config), config.aesSecret),
  }));
}

export async function getIntegration(id: string, ownerId: string | null) {
  const integration = await IntegrationModel.findOne({
    _id: id,
    ...(ownerId ? { ownerId } : {}),
  }).lean();
  if (!integration) throw createError("Integration not found", 404);
  return {
    ...integration,
    config: decryptConfig(toConfigObject(integration.config), config.aesSecret),
  };
}

export async function updateIntegration(id: string, ownerId: string | null, input: any) {
  const existing = await IntegrationModel.findOne({
    _id: id,
    ...(ownerId ? { ownerId } : {}),
  });
  if (!existing) throw createError("Integration not found", 404);

  const data: Record<string, unknown> = {};
  if (input.provider !== undefined) {
    data.provider = input.provider;
    if (input.type === undefined) data.type = inferTypeFromProvider(input.provider);
  }
  if (input.config !== undefined) {
    data.config = encryptConfig(toConfigObject(input.config), config.aesSecret);
  }
  if (input.name !== undefined) data.name = input.name || null;
  if (input.type !== undefined) data.type = input.type;

  const updated = await IntegrationModel.findByIdAndUpdate(id, { $set: data }, { returnDocument: "after" }).lean();
  if (!updated) throw createError("Integration not found after update", 404);
  return {
    ...updated,
    config: decryptConfig(toConfigObject(updated.config), config.aesSecret),
  };
}

export async function deleteIntegration(id: string, ownerId: string | null) {
  const existing = await IntegrationModel.findOne({
    _id: id,
    ...(ownerId ? { ownerId } : {}),
  });
  if (!existing) throw createError("Integration not found", 404);
  await IntegrationModel.deleteOne({ _id: id });
}

// Playground Settings

export async function getChatSettingByPlayground(playgroundId: string, _ownerId: string | null) {
  let playground = await AgentPlaygroundModel.findOne({ id: playgroundId, ...(_ownerId ? { ownerId: _ownerId } : {}) }).lean();
  if (!playground && mongoose.Types.ObjectId.isValid(playgroundId)) {
    playground = await AgentPlaygroundModel.findById(playgroundId).lean();
  }
  if (!playground) throw createError("Playground not found", 404);

  const integration = await IntegrationModel.findById(playground.integrationId).lean();
  if (!integration) throw createError("Integration not found for this playground", 404);

  const decryptedConfig = decryptConfig(toConfigObject(integration.config), config.aesSecret);

  return {
    integrationId: integration._id,
    playgroundId: playground.id,
    provider: integration.provider,
    ownerId: integration.ownerId,
    name: integration.name,
    type: integration.type,
    config: decryptedConfig,
    model: playground.model,
    temperature: playground.temperature,
    systemPrompt: playground.systemPrompt,
    reasoningEffort: playground.reasoningEffort,
    messages: playground.messages,
    playgroundType: playground.playgroundType,
    tools: playground.tools || [],
    version: playground.version,
    promptId: playground.promptId,
    createdAt: playground.createdAt,
    updatedAt: playground.updatedAt,
  };
}

export async function upsertPlaygroundSetting(
  playgroundId: string,
  ownerId: string,
  data: {
    name?: string;
    description?: string;
    systemPrompt?: string;
    temperature?: number;
    model?: string;
    integrationId?: string;
    promptId?: string;
    reasoningEffort?: string;
    playgroundType?: string;
    tools?: string[];
  },
) {
  const existing = await AgentPlaygroundModel.findOne({ id: playgroundId, ownerId }).lean();
  const now = Math.floor(Date.now() / 1000);

  if (existing) {
    const update: Record<string, unknown> = { updatedAt: now };
    if (data.name !== undefined) update.name = data.name;
    if (data.description !== undefined) update.description = data.description;
    if (data.systemPrompt !== undefined) update.systemPrompt = data.systemPrompt;
    if (data.temperature !== undefined) update.temperature = data.temperature;
    if (data.model !== undefined) update.model = data.model;
    if (data.integrationId !== undefined) update.integrationId = data.integrationId;
    if (data.promptId !== undefined) update.promptId = data.promptId;
    if (data.reasoningEffort !== undefined) update.reasoningEffort = data.reasoningEffort;
    if (data.playgroundType !== undefined) update.playgroundType = data.playgroundType;
    if (data.tools !== undefined) update.tools = data.tools;
    const updated = await AgentPlaygroundModel.findOneAndUpdate({ id: playgroundId }, { $set: update }, { new: true }).lean();
    return updated;
  }

  const created = await AgentPlaygroundModel.create({
    id: playgroundId,
    ownerId,
    name: data.name ?? "Playground",
    description: data.description ?? "",
    systemPrompt: data.systemPrompt ?? "",
    temperature: data.temperature ?? 0.7,
    model: data.model ?? "",
    integrationId: data.integrationId ?? "",
    promptId: (data.promptId as any) ?? null,
    reasoningEffort: (data.reasoningEffort as any) ?? null,
    playgroundType: data.playgroundType ?? "development",
    tools: data.tools ?? [],
    version: 1,
    createdAt: now,
    updatedAt: now,
  });
  return created.toObject();
}

export async function deletePlaygroundSetting(playgroundId: string, ownerId: string) {
  const existing = await AgentPlaygroundModel.findOne({ id: playgroundId, ownerId }).lean();
  if (!existing) throw createError("Playground not found", 404);
  await AgentPlaygroundModel.deleteOne({ id: playgroundId });
}
