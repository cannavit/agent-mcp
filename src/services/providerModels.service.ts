import { ProviderModelsModel } from "../models/ProviderModels.js";

export async function getCachedProviderModels(integrationId: string) {
  const cached = await ProviderModelsModel.findOne({ integrationId });
  if (!cached) return null;

  const age = Date.now() - cached.updatedAt.getTime();
  if (age > 24 * 60 * 60 * 1000) {
    await ProviderModelsModel.deleteOne({ integrationId });
    return null;
  }

  return cached;
}

export async function setCachedProviderModels(
  integrationId: string,
  ownerId: string,
  provider: string,
  api: string | null,
  models: any[],
) {
  await ProviderModelsModel.findOneAndUpdate(
    { integrationId },
    {
      integrationId,
      ownerId,
      provider,
      api: api || "",
      models,
    },
    { upsert: true, new: true },
  );
}
