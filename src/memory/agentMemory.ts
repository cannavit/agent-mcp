import mongoose, { Schema, model, Model, Document } from "mongoose";

export interface IMemoryMessage {
  _id?: string;
  role: "user" | "assistant" | "tool";
  content: string;
  tool_call_id?: string;
  name?: string;
  timestamp: Date;
}

export interface IAgentMemory extends Document {
  portfolioId: string;
  messages: IMemoryMessage[];
  maxEntries: number;
  createdAt: Date;
  updatedAt: Date;
}

const MemoryMessageSchema = new Schema<IMemoryMessage>(
  {
    role: { type: String, enum: ["user", "assistant", "tool"], required: true },
    content: { type: String, required: true },
    tool_call_id: { type: String },
    name: { type: String },
    timestamp: { type: Date, default: Date.now },
  },
);

const AgentMemorySchema = new Schema<IAgentMemory>({
  portfolioId: { type: String, required: true, unique: true, index: true },
  messages: [MemoryMessageSchema],
  maxEntries: { type: Number, default: 10 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { collection: "AgentMemory" });

AgentMemorySchema.pre("save", function () {
  this.updatedAt = new Date();
  if (this.messages.length > this.maxEntries) {
    this.messages = this.messages.slice(-this.maxEntries);
  }
});

export const AgentMemory: Model<IAgentMemory> =
  mongoose.models.AgentMemory || model<IAgentMemory>("AgentMemory", AgentMemorySchema);

export async function loadMemory(portfolioId: string): Promise<IMemoryMessage[]> {
  const doc = await AgentMemory.findOne({ portfolioId }).lean();
  return doc?.messages ?? [];
}

export async function saveMemory(
  portfolioId: string,
  messages: IMemoryMessage[],
  maxEntries = 10,
): Promise<void> {
  await AgentMemory.findOneAndUpdate(
    { portfolioId },
    {
      $set: {
        messages: messages.slice(-maxEntries),
        maxEntries,
        updatedAt: new Date(),
      },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true },
  );
}

export function stripToolContent(msg: IMemoryMessage): IMemoryMessage {
  if (msg.role === "tool" && msg.content.length > 500) {
    return { ...msg, content: `${msg.content.slice(0, 500)}... [truncated]` };
  }
  return msg;
}

export function messagesForLLM(messages: IMemoryMessage[]): any[] {
  return messages
    .map(stripToolContent)
    .map((m) => ({
      role: m.role,
      content: m.content,
      ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}),
      ...(m.name ? { name: m.name } : {}),
    }));
}

// ── AgentMemoryPlayground (for playground/testing) ──

export interface IAgentMemoryPlayground extends Document {
  playgroundId: string;
  messages: IMemoryMessage[];
  maxEntries: number;
  createdAt: Date;
  updatedAt: Date;
}

const AgentMemoryPlaygroundSchema = new Schema<IAgentMemoryPlayground>({
  playgroundId: { type: String, required: true, unique: true, index: true },
  messages: [MemoryMessageSchema],
  maxEntries: { type: Number, default: 90 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { collection: "AgentMemoryPlayground" });

AgentMemoryPlaygroundSchema.pre("save", function () {
  this.updatedAt = new Date();
  if (this.messages.length > this.maxEntries) {
    this.messages = this.messages.slice(-this.maxEntries);
  }
});

export const AgentMemoryPlayground: Model<IAgentMemoryPlayground> =
  mongoose.models.AgentMemoryPlayground || model<IAgentMemoryPlayground>("AgentMemoryPlayground", AgentMemoryPlaygroundSchema);

export async function loadPlaygroundMemory(playgroundId: string): Promise<IMemoryMessage[]> {
  const doc = await AgentMemoryPlayground.findOne({ playgroundId }).lean();
  return doc?.messages ?? [];
}

export async function savePlaygroundMemory(
  playgroundId: string,
  messages: IMemoryMessage[],
  maxEntries = 90,
): Promise<void> {
  await AgentMemoryPlayground.findOneAndUpdate(
    { playgroundId },
    {
      $set: {
        messages: messages.slice(-maxEntries),
        maxEntries,
        updatedAt: new Date(),
      },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true },
  );
}
