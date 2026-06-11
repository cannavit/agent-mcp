import mongoose, { Schema, model, Model, Document } from "mongoose";

export interface IProviderModels extends Document {
  integrationId: string;
  provider: string;
  api?: string;
  ownerId: string;
  models: any[];
  createdAt: Date;
  updatedAt: Date;
}

const ProviderModelsSchema = new Schema<IProviderModels>({
  integrationId: { type: String, required: true, unique: true, index: true },
  provider: { type: String, required: true },
  api: { type: String },
  ownerId: { type: String, required: true },
  models: { type: [Schema.Types.Mixed], default: [] } as any,
}, { timestamps: true, collection: "ProviderModels" });

export const ProviderModelsModel: Model<IProviderModels> =
  mongoose.models.ProviderModels || model<IProviderModels>("ProviderModels", ProviderModelsSchema);
