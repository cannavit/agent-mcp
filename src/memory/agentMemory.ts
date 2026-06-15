import mongoose, { Schema, model, Model, Document } from "mongoose";

export interface IMemoryMessage {
  _id?: string;
  role: "user" | "assistant" | "tool";
  content: string;
  tool_call_id?: string;
  name?: string;
  timestamp: Date;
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

// ── AgentMemoryPlayground ──

export interface IAgentMemoryPlayground extends Document {
  playgroundId: string;
  messages: IMemoryMessage[];
  maxEntries: number;
  ownerId?: string;
  mark?: string;
  promptId?: string;
  name?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AgentMemoryPlaygroundSchema = new Schema<IAgentMemoryPlayground>({
  playgroundId: { type: String, required: true, unique: true, index: true },
  messages: [MemoryMessageSchema],
  maxEntries: { type: Number, default: 90 },
  ownerId: { type: String, index: true },
  mark: { type: String },
  promptId: { type: String },
  name: { type: String },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { collection: "AgentMemory" });

AgentMemoryPlaygroundSchema.pre("save", function () {
  this.updatedAt = new Date();
  if (this.messages.length > this.maxEntries) {
    this.messages = this.messages.slice(-this.maxEntries);
  }
});

export const AgentMemoryPlayground: Model<IAgentMemoryPlayground> =
  mongoose.models.AgentMemoryPlayground || model<IAgentMemoryPlayground>("AgentMemoryPlayground", AgentMemoryPlaygroundSchema);

let _indexesDropped = false;
async function ensureIndexes() {
  if (_indexesDropped) return;
  _indexesDropped = true;
  try {
    await AgentMemoryPlayground.collection.dropIndex("AgentMemory_portfolioId_key");
  } catch {}
  try {
    await AgentMemoryPlayground.collection.dropIndex("AgentMemoryPlayground_portfolioId_key");
  } catch {}
}

export async function loadPlaygroundMemory(playgroundId: string): Promise<IMemoryMessage[]> {
  const doc = await AgentMemoryPlayground.findOne({ playgroundId }).lean();
  return doc?.messages ?? [];
}

export async function savePlaygroundMemory(
  playgroundId: string,
  messages: IMemoryMessage[],
  maxEntries = 90,
  meta?: { ownerId?: string; mark?: string; promptId?: string; name?: string },
): Promise<void> {
  const clean = messages.slice(-maxEntries).map(({ _id, ...m }) => ({
    role: m.role,
    content: m.content,
    tool_call_id: m.tool_call_id,
    name: m.name,
    timestamp: m.timestamp ? (m.timestamp instanceof Date ? m.timestamp : new Date(m.timestamp)) : new Date(),
  }));
  const $set: Record<string, any> = {
    messages: clean,
    maxEntries,
    updatedAt: new Date(),
  };
  if (meta?.ownerId) $set.ownerId = meta.ownerId;
  if (meta?.mark) $set.mark = meta.mark;
  if (meta?.promptId) $set.promptId = meta.promptId;
  if (meta?.name) $set.name = meta.name;

  await AgentMemoryPlayground.findOneAndUpdate(
    { playgroundId },
    { $set, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
}

export async function loadMemoryById(id: string): Promise<IMemoryMessage[]> {
  const doc = await AgentMemoryPlayground.findById(id).lean();
  return doc?.messages ?? [];
}

export async function saveMemoryById(
  id: string,
  messages: IMemoryMessage[],
  maxEntries = 90,
  meta?: { ownerId?: string; mark?: string; promptId?: string; name?: string },
): Promise<void> {
  const clean = messages.slice(-maxEntries).map(({ _id, ...m }) => ({
    role: m.role,
    content: m.content,
    tool_call_id: m.tool_call_id,
    name: m.name,
    timestamp: m.timestamp ? (m.timestamp instanceof Date ? m.timestamp : new Date(m.timestamp)) : new Date(),
  }));
  const $set: Record<string, any> = {
    messages: clean,
    maxEntries,
    updatedAt: new Date(),
  };
  if (meta?.ownerId) $set.ownerId = meta.ownerId;
  if (meta?.mark) $set.mark = meta.mark;
  if (meta?.promptId) $set.promptId = meta.promptId;
  if (meta?.name) $set.name = meta.name;
  await AgentMemoryPlayground.findByIdAndUpdate(id, { $set });
}

export async function getChatSetting(playgroundId: string): Promise<IAgentMemoryPlayground | null> {
  return AgentMemoryPlayground.findOne({ playgroundId }).lean();
}

export async function getChatSettingById(id: string): Promise<IAgentMemoryPlayground | null> {
  return AgentMemoryPlayground.findById(id).lean();
}

export async function updateChatSettingById(
  id: string,
  data: { name?: string; mark?: string; ownerId?: string; promptId?: string },
): Promise<IAgentMemoryPlayground | null> {
  const $set: Record<string, any> = { updatedAt: new Date() };
  if (data.name !== undefined) $set.name = data.name;
  if (data.mark !== undefined) $set.mark = data.mark;
  if (data.ownerId !== undefined) $set.ownerId = data.ownerId;
  if (data.promptId !== undefined) $set.promptId = data.promptId;
  return AgentMemoryPlayground.findByIdAndUpdate(id, { $set }, { returnDocument: "after" }).lean();
}

export async function deleteChatSettingById(id: string): Promise<boolean> {
  const result = await AgentMemoryPlayground.findByIdAndDelete(id);
  return result !== null;
}

export async function listChatSettings(ownerId: string, mark?: string): Promise<Array<{ _id: any; playgroundId: string; name?: string; mark?: string; promptId?: string }>> {
  const filter: Record<string, any> = { ownerId };
  if (mark) filter.mark = mark;
  const docs = await AgentMemoryPlayground.find(
    filter,
    { playgroundId: 1, name: 1, mark: 1, promptId: 1, _id: 1 },
  ).sort({ updatedAt: -1 }).lean();
  return docs;
}

export async function createChatSetting(
  playgroundId: string,
  meta: { ownerId: string; mark: string; name: string; promptId?: string },
): Promise<IAgentMemoryPlayground> {
  await ensureIndexes();
  const $set: Record<string, any> = {
    playgroundId,
    ownerId: meta.ownerId,
    mark: meta.mark,
    name: meta.name,
    messages: [],
    maxEntries: 90,
    updatedAt: new Date(),
  };
  if (meta.promptId) $set.promptId = meta.promptId;
  const doc = await AgentMemoryPlayground.findOneAndUpdate(
    { playgroundId },
    { $set, $setOnInsert: { createdAt: new Date() } },
    { upsert: true, returnDocument: "after" },
  );
  if (!doc) throw new Error("Failed to create chat setting");
  return doc;
}
