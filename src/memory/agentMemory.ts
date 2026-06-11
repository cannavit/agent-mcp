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
