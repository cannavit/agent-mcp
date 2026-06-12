import mongoose, { Schema, model, Model } from "mongoose";

export interface IAgentSettings {
  ownerId: string;
  modelCapabilities?: Record<string, unknown>;
  temperature?: number;
  cache?: number;
  systemPrompt?: string;
  prompt?: string;
  integrationId?: string;
  providerId?: string;
  model?: string;
  modelName?: string;
  structuredOutput?: boolean;
  toolCall?: boolean;
  reasoning?: boolean;
  reasoningEffort?: string;
  createdAt?: number;
  updatedAt?: number;
}

const AgentSettingsSchema = new Schema<Record<string, unknown>>({
  ownerId: { type: String, required: true, unique: true, index: true },
  modelCapabilities: { type: Schema.Types.Mixed },
  temperature: { type: Number, default: 0.7 },
  cache: { type: Number, default: 5 },
  systemPrompt: { type: String },
  prompt: { type: String },
  integrationId: { type: String },
  providerId: { type: String },
  model: { type: String },
  modelName: { type: String },
  structuredOutput: { type: Boolean, default: false },
  toolCall: { type: Boolean, default: false },
  reasoning: { type: Boolean, default: false },
  reasoningEffort: { type: String, default: "high" },
  createdAt: { type: Number },
  updatedAt: { type: Number },
}, { collection: "AgentSettings" });

export const AgentSettingsModel: Model<Record<string, unknown>> =
  mongoose.models.AgentSettings || model<Record<string, unknown>>("AgentSettings", AgentSettingsSchema);
