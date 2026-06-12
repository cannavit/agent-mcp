import { AgentSettingsModel } from "../models/AgentSettings.js";
import { createError } from "../common/errors.js";
import type { IAgentSettings } from "../models/AgentSettings.js";

function toSettings(doc: Record<string, unknown> | null): IAgentSettings | null {
  if (!doc) return null;
  return {
    ownerId: doc.ownerId as string,
    modelCapabilities: doc.modelCapabilities as Record<string, unknown> | undefined,
    temperature: doc.temperature as number | undefined,
    cache: doc.cache as number | undefined,
    systemPrompt: doc.systemPrompt as string | undefined,
    prompt: doc.prompt as string | undefined,
    integrationId: doc.integrationId as string | undefined,
    providerId: doc.providerId as string | undefined,
    model: doc.model as string | undefined,
    modelName: doc.modelName as string | undefined,
    structuredOutput: doc.structuredOutput as boolean | undefined,
    toolCall: doc.toolCall as boolean | undefined,
    reasoning: doc.reasoning as boolean | undefined,
    reasoningEffort: doc.reasoningEffort as string | undefined,
    createdAt: doc.createdAt as number | undefined,
    updatedAt: doc.updatedAt as number | undefined,
  };
}

export async function getAgentSettings(ownerId: string): Promise<IAgentSettings | null> {
  const doc = await AgentSettingsModel.findOne({ ownerId }).lean();
  return toSettings(doc as Record<string, unknown> | null);
}

export async function upsertAgentSettings(
  ownerId: string,
  data: Partial<IAgentSettings>,
): Promise<IAgentSettings> {
  const now = Math.floor(Date.now() / 1000);
  const existing = await AgentSettingsModel.findOne({ ownerId });

  if (existing) {
    const update: Record<string, unknown> = { updatedAt: now };
    if (data.modelCapabilities !== undefined) update.modelCapabilities = data.modelCapabilities;
    if (data.temperature !== undefined) update.temperature = data.temperature;
    if (data.cache !== undefined) update.cache = data.cache;
    if (data.systemPrompt !== undefined) update.systemPrompt = data.systemPrompt;
    if (data.prompt !== undefined) update.prompt = data.prompt;
    if (data.integrationId !== undefined) update.integrationId = data.integrationId;
    if (data.providerId !== undefined) update.providerId = data.providerId;
    if (data.model !== undefined) update.model = data.model;
    if (data.modelName !== undefined) update.modelName = data.modelName;
    if (data.structuredOutput !== undefined) update.structuredOutput = data.structuredOutput;
    if (data.toolCall !== undefined) update.toolCall = data.toolCall;
    if (data.reasoning !== undefined) update.reasoning = data.reasoning;
    if (data.reasoningEffort !== undefined) update.reasoningEffort = data.reasoningEffort;
    const updated = await AgentSettingsModel.findOneAndUpdate({ ownerId }, { $set: update }, { new: true }).lean();
    if (!updated) throw createError("Failed to update agent settings", 500);
    const result = toSettings(updated as Record<string, unknown>);
    if (!result) throw createError("Failed to read agent settings after update", 500);
    return result;
  }

  const created = await AgentSettingsModel.create({
    ownerId,
    modelCapabilities: data.modelCapabilities ?? {},
    temperature: data.temperature ?? 0.7,
    cache: data.cache ?? 5,
    systemPrompt: data.systemPrompt ?? "",
    prompt: data.prompt ?? "",
    integrationId: data.integrationId ?? "",
    providerId: data.providerId ?? "",
    model: data.model ?? "",
    modelName: data.modelName ?? "",
    structuredOutput: data.structuredOutput ?? false,
    toolCall: data.toolCall ?? false,
    reasoning: data.reasoning ?? false,
    reasoningEffort: data.reasoningEffort ?? "high",
    createdAt: now,
    updatedAt: now,
  });
  const result = toSettings(created.toObject() as Record<string, unknown>);
  if (!result) throw createError("Failed to read agent settings after create", 500);
  return result;
}

export async function deleteAgentSettings(ownerId: string): Promise<void> {
  const existing = await AgentSettingsModel.findOne({ ownerId });
  if (!existing) throw createError("Agent settings not found", 404);
  await AgentSettingsModel.deleteOne({ ownerId });
}
