import mongoose, { Schema, model, Model, Document } from "mongoose";

export interface IAgentPublish extends Omit<Document, 'model'> {
  _v: number;
  ownerId: mongoose.Types.ObjectId;
  promptId: mongoose.Types.ObjectId;
  portfolioId?: string | null;
  name: string;
  description: string;
  systemPrompt: string;
  temperature: number;
  maxEntries: number;
  model: string;
  integrationId: string;
  reasoningEffort?: string;
  tools: string[];
  allowed: string[];
  defaultTaskPrompt: string;
  task: any;
  executionHistoryKeep: number;
  playgroundVersion: number;
  createdAt: number;
  updatedAt: number;
}

const AgentPublishSchema = new Schema<IAgentPublish>({
  _v: { type: Number, default: 1 },
  ownerId: { type: Schema.Types.ObjectId, required: true, index: true },
  promptId: { type: Schema.Types.ObjectId, required: true, index: true },
  portfolioId: { type: String, default: null },
  name: { type: String, default: "" },
  description: { type: String, default: "" },
  systemPrompt: { type: String, default: "" },
  temperature: { type: Number, default: 0.7 },
  maxEntries: { type: Number, default: 50 },
  model: { type: String, default: "" },
  integrationId: { type: String, required: true },
  reasoningEffort: { type: String },
  tools: { type: [String], default: [] },
  allowed: { type: [String], default: ["prompt"] },
  defaultTaskPrompt: { type: String, default: "" },
  task: { type: Schema.Types.Mixed, default: null },
  executionHistoryKeep: { type: Number, default: 20 },
  playgroundVersion: { type: Number, default: 1 },
  createdAt: { type: Number, default: () => Math.floor(Date.now() / 1000) },
  updatedAt: { type: Number, default: () => Math.floor(Date.now() / 1000) },
}, { collection: "AgentPublish" });

export const AgentPublishModel: Model<IAgentPublish> =
  mongoose.models.AgentPublish || model<IAgentPublish>("AgentPublish", AgentPublishSchema);
