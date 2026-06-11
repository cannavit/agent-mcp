import mongoose, { Schema, model, Model, Document } from "mongoose";

export interface IAgentPrompt extends Document {
  ownerId: mongoose.Types.ObjectId;
  name: string;
  description: string;
  content: string;
  temperature: number;
  createdAt: Date;
  updatedAt: Date;
}

const AgentPromptSchema = new Schema<IAgentPrompt>({
  ownerId: { type: Schema.Types.ObjectId, required: true, index: true },
  name: { type: String, required: true },
  description: { type: String, default: "" },
  content: { type: String, required: true },
  temperature: { type: Number, default: 0.7, min: 0, max: 1 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { collection: "AgentPrompts" });

AgentPromptSchema.pre("save", function () {
  this.updatedAt = new Date();
});

export type ExecutionDay = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";

export interface IAgentTask extends Document {
  ownerId: mongoose.Types.ObjectId;
  promptId: mongoose.Types.ObjectId;
  name: string;
  portfolioId: string | null;
  listPortfolios: string[];
  description: string;
  executionDays: ExecutionDay[];
  executionHour: string;
  executionRepetition: string;
  taskPrompt: string;
  status: "idle" | "running" | "success" | "failed";
  statusMessage: string;
  history: string[];
  enabled: boolean;
  reasoningEffort: "low" | "medium" | "high";
  nextRunAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AgentTaskSchema = new Schema<IAgentTask>({
  ownerId: { type: Schema.Types.ObjectId, required: true, index: true },
  promptId: { type: Schema.Types.ObjectId, ref: "AgentPrompt", required: true },
  name: { type: String, default: "" },
  portfolioId: { type: String, default: null },
  listPortfolios: { type: [String], default: [] },
  description: { type: String, default: "" },
  executionDays: { type: [String], default: [] },
  executionHour: { type: String, default: "09:00" },
  executionRepetition: { type: String, default: "1" },
  taskPrompt: { type: String, default: "" },
  status: { type: String, enum: ["idle", "running", "success", "failed"], default: "idle" },
  statusMessage: { type: String, default: "" },
  history: { type: [String], default: [] },
  enabled: { type: Boolean, default: true },
  reasoningEffort: { type: String, enum: ["low", "medium", "high"], default: "medium" },
  nextRunAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { collection: "AgentTask" });

AgentTaskSchema.pre("save", function () {
  this.updatedAt = new Date();
});

export const AgentPrompt: Model<IAgentPrompt> =
  mongoose.models.AgentPrompt || model<IAgentPrompt>("AgentPrompt", AgentPromptSchema);

export const AgentTask: Model<IAgentTask> =
  mongoose.models.AgentTask || model<IAgentTask>("AgentTask", AgentTaskSchema);
