import mongoose, { Schema, model, Model, Document } from "mongoose";

export interface IAgentPlayground extends Omit<Document, 'model'> {
  id: string;
  ownerId: string;
  promptId?: string;
  portfolioId?: string;
  name: string;
  description: string;
  systemPrompt: string;
  temperature: number;
  maxEntries: number;
  model: string;
  integrationId: string;
  messages: any[];
  reasoningEffort?: string;
  tools: string[];
  version: number;
  published: boolean;
  publishedVersion?: number;
  playgroundType: string;
  createdAt: number;
  updatedAt: number;
}

const AgentPlaygroundSchema = new Schema<IAgentPlayground>({
  id: { type: String, required: true, unique: true },
  ownerId: { type: String, required: true, index: true },
  promptId: { type: String },
  portfolioId: { type: String },
  name: { type: String, default: "Playground" },
  description: { type: String, default: "" },
  systemPrompt: { type: String, default: "" },
  temperature: { type: Number, default: 0.7 },
  maxEntries: { type: Number, default: 50 },
  model: { type: String, default: "" },
  integrationId: { type: String, default: "" },
  messages: { type: Schema.Types.Mixed, default: [] },
  reasoningEffort: { type: String },
  tools: { type: [String], default: [] },
  version: { type: Number, default: 1 },
  published: { type: Boolean, default: false },
  publishedVersion: { type: Number },
  playgroundType: { type: String, default: "development" },
  createdAt: { type: Number, default: 0 },
  updatedAt: { type: Number, default: 0 },
}, { collection: "AgentPlayground" });

export const AgentPlaygroundModel: Model<IAgentPlayground> =
  mongoose.models.AgentPlayground || model<IAgentPlayground>("AgentPlayground", AgentPlaygroundSchema);
