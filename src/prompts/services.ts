import mongoose from "mongoose";
import { AgentPrompt, AgentTask } from "./schemas.js";
import type { IAgentPrompt, IAgentTask, ExecutionDay } from "./schemas.js";

function toOid(id: string): mongoose.Types.ObjectId {
  return new mongoose.Types.ObjectId(id);
}

// ── AgentPrompt CRUD ──

export async function createPrompt(
  ownerId: string,
  data: { name: string; description?: string; content: string; temperature?: number },
): Promise<IAgentPrompt> {
  const oid = toOid(ownerId);
  return AgentPrompt.create({ ownerId: oid, ...data });
}

export async function updatePrompt(
  ownerId: string,
  promptId: string,
  data: { name?: string; description?: string; content?: string; temperature?: number },
): Promise<IAgentPrompt | null> {
  return AgentPrompt.findOneAndUpdate(
    { _id: promptId, ownerId: toOid(ownerId) },
    { $set: { ...data, updatedAt: new Date() } },
    { new: true },
  );
}

export async function deletePrompt(ownerId: string, promptId: string): Promise<boolean> {
  const result = await AgentPrompt.deleteOne({ _id: promptId, ownerId: toOid(ownerId) });
  return result.deletedCount > 0;
}

export async function listCustomPrompts(ownerId: string): Promise<IAgentPrompt[]> {
  return AgentPrompt.find({ ownerId: toOid(ownerId) }).sort({ name: 1 }).lean();
}

export async function getCustomPrompt(
  ownerId: string,
  name: string,
): Promise<IAgentPrompt | null> {
  return AgentPrompt.findOne({ ownerId: toOid(ownerId), name }).lean();
}

export async function getPromptById(
  ownerId: string,
  promptId: string,
): Promise<IAgentPrompt | null> {
  return AgentPrompt.findOne({ _id: promptId, ownerId: toOid(ownerId) }).lean();
}

// ── AgentTask CRUD ──

export async function createTask(
  ownerId: string,
  data: {
    promptId: string;
    name?: string;
    portfolioId?: string | null;
    listPortfolios?: string[];
    description?: string;
    executionDays?: ExecutionDay[];
    executionHour?: string;
    executionRepetition?: string;
    taskPrompt?: string;
    reasoningEffort?: "low" | "medium" | "high";
  },
): Promise<IAgentTask> {
  const oid = toOid(ownerId);
  const prompt = await AgentPrompt.findOne({ _id: data.promptId, ownerId: oid });
  if (!prompt) {
    throw new Error("Prompt not found or does not belong to this user");
  }

  const nextRunAt = computeNextRun({
    executionDays: data.executionDays || [],
    executionHour: data.executionHour || "09:00",
    executionRepetition: data.executionRepetition || "1",
  });

  return AgentTask.create({
    ownerId: oid,
    promptId: new mongoose.Types.ObjectId(data.promptId),
    name: data.name || "",
    portfolioId: data.portfolioId ?? null,
    listPortfolios: data.listPortfolios || [],
    description: data.description || "",
    executionDays: data.executionDays || [],
    executionHour: data.executionHour || "09:00",
    executionRepetition: data.executionRepetition || "1",
    taskPrompt: data.taskPrompt || "",
    history: [],
    enabled: true,
    reasoningEffort: data.reasoningEffort || "medium",
    nextRunAt,
  });
}

export async function updateTask(
  ownerId: string,
  taskId: string,
  data: {
    promptId?: string;
    name?: string;
    portfolioId?: string | null;
    listPortfolios?: string[];
    description?: string;
    executionDays?: ExecutionDay[];
    executionHour?: string;
    executionRepetition?: string;
    taskPrompt?: string;
    enabled?: boolean;
    reasoningEffort?: "low" | "medium" | "high";
  },
): Promise<IAgentTask | null> {
  const oid = toOid(ownerId);
  const update: any = { updatedAt: new Date() };
  if (data.promptId) {
    const prompt = await AgentPrompt.findOne({ _id: data.promptId, ownerId: oid });
    if (!prompt) throw new Error("Prompt not found");
    update.promptId = new mongoose.Types.ObjectId(data.promptId);
  }
  if (data.name !== undefined) update.name = data.name;
  if (data.portfolioId !== undefined) update.portfolioId = data.portfolioId;
  if (data.listPortfolios !== undefined) update.listPortfolios = data.listPortfolios;
  if (data.description !== undefined) update.description = data.description;
  if (data.executionDays !== undefined) update.executionDays = data.executionDays;
  if (data.executionHour !== undefined) update.executionHour = data.executionHour;
  if (data.executionRepetition !== undefined) update.executionRepetition = data.executionRepetition;
  if (data.taskPrompt !== undefined) update.taskPrompt = data.taskPrompt;
  if (data.reasoningEffort !== undefined) update.reasoningEffort = data.reasoningEffort;
  if (data.enabled !== undefined) update.enabled = data.enabled;

  if (data.executionDays !== undefined || data.executionHour !== undefined || data.executionRepetition !== undefined) {
    const existing = await AgentTask.findOne({ _id: taskId });
    update.nextRunAt = computeNextRun({
      executionDays: data.executionDays ?? existing?.executionDays ?? [],
      executionHour: data.executionHour ?? existing?.executionHour ?? "09:00",
      executionRepetition: data.executionRepetition ?? existing?.executionRepetition ?? "1",
    });
  }

  return AgentTask.findOneAndUpdate(
    { _id: taskId, ownerId: oid },
    { $set: update },
    { new: true },
  );
}

export async function deleteTask(ownerId: string, taskId: string): Promise<boolean> {
  const result = await AgentTask.deleteOne({ _id: taskId, ownerId: toOid(ownerId) });
  return result.deletedCount > 0;
}

export async function listTasks(ownerId: string): Promise<IAgentTask[]> {
  return AgentTask.find({ ownerId: toOid(ownerId) }).sort({ createdAt: -1 }).lean();
}

export async function getTask(ownerId: string, taskId: string): Promise<IAgentTask | null> {
  return AgentTask.findOne({ _id: taskId, ownerId: toOid(ownerId) }).lean();
}

// ── Helpers ──

const DAY_INDEX: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3,
  thursday: 4, friday: 5, saturday: 6,
};

function computeNextRun(schedule: {
  executionDays: ExecutionDay[];
  executionHour: string;
  executionRepetition: string;
}): Date | null {
  const days = schedule.executionDays;
  if (!days || days.length === 0) return null;

  const [hour, minute] = schedule.executionHour.split(":").map(Number);
  if (isNaN(hour) || isNaN(minute)) return null;

  const now = new Date();
  const today = now.getDay();
  const daySet = new Set(days.map(d => DAY_INDEX[d.toLowerCase()]));

  for (let offset = 0; offset < 7; offset++) {
    const candidateDay = (today + offset) % 7;
    if (daySet.has(candidateDay)) {
      const next = new Date(now);
      next.setDate(now.getDate() + offset);
      next.setHours(hour, minute, 0, 0);
      if (next.getTime() > now.getTime()) {
        return next;
      }
    }
  }
  return null;
}

export function computeNextRunFromSchedule(schedule: {
  executionDays: ExecutionDay[];
  executionHour: string;
  executionRepetition: string;
}): Date | null {
  return computeNextRun(schedule);
}

export async function fetchDueTasks(): Promise<IAgentTask[]> {
  return AgentTask.find({
    enabled: true,
    nextRunAt: { $lte: new Date() },
  }).populate("promptId").lean();
}

export async function updateTaskStatus(
  taskId: string,
  status: "idle" | "running" | "success" | "failed",
  statusMessage?: string,
): Promise<void> {
  const update: any = { status };
  if (statusMessage !== undefined) update.statusMessage = statusMessage;
  await AgentTask.updateOne({ _id: taskId }, { $set: update });
}


