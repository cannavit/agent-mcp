import type { Request, Response } from "express";
import { listAllPrompts, getBuiltinPromptById } from "../prompts/index.js";
import {
  createPrompt,
  updatePrompt,
  deletePrompt,
  getPromptById,
  createTask,
  updateTask,
  deleteTask,
  listTasks,
  getTask,
} from "../prompts/services.js";
import { startScheduler } from "../prompts/scheduler.js";
import security from "../auth/security.js";

function getOwnerId(req: Request): string {
  return req.user?.sub || "";
}

// ── GET /v1/agent/prompts ──

export async function handleListPrompts(req: Request, res: Response): Promise<void> {
  const ownerId = getOwnerId(req);
  try {
    const prompts = await listAllPrompts(ownerId);
    res.json({ success: true, data: prompts });
  } catch (error: any) {
    res.status(500).json({ error: "Internal Error", message: error.message });
  }
}

// ── GET /v1/agent/prompt ──

export async function handleGetPrompt(req: Request, res: Response): Promise<void> {
  const ownerId = getOwnerId(req);
  const promptId = String(req.query.promptId || "");
  if (!promptId) {
    res.status(400).json({ error: "Bad Request", message: "promptId query parameter is required" });
    return;
  }
  try {
    const builtin = getBuiltinPromptById(promptId);
    if (builtin) {
      res.json({ success: true, data: builtin });
      return;
    }
    const custom = await getPromptById(ownerId, promptId);
    if (!custom) {
      res.status(404).json({ error: "Not Found", message: "Prompt not found" });
      return;
    }
    res.json({ success: true, data: custom });
  } catch (error: any) {
    res.status(500).json({ error: "Internal Error", message: error.message });
  }
}

// ── POST /v1/agent/prompts ──

export async function handleCreatePrompt(req: Request, res: Response): Promise<void> {
  const ownerId = getOwnerId(req);
  const { name, description, content, temperature } = req.body || {};
  if (!name || !content) {
    res.status(400).json({ error: "Bad Request", message: "name and content are required" });
    return;
  }
  try {
    const prompt = await createPrompt(ownerId, { name, description, content, temperature });
    res.status(201).json({ success: true, data: prompt });
  } catch (error: any) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
}

// ── PUT /v1/agent/prompts/:id ──

export async function handleUpdatePrompt(req: Request, res: Response): Promise<void> {
  const ownerId = getOwnerId(req);
  const promptId = String(req.params.id);
  const data = req.body || {};
  try {
    const prompt = await updatePrompt(ownerId, promptId, data);
    if (!prompt) {
      res.status(404).json({ error: "Not Found", message: "Prompt not found" });
      return;
    }
    res.json({ success: true, data: prompt });
  } catch (error: any) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
}

// ── DELETE /v1/agent/prompts/:id ──

export async function handleDeletePrompt(req: Request, res: Response): Promise<void> {
  const ownerId = getOwnerId(req);
  const promptId = String(req.params.id);
  try {
    const deleted = await deletePrompt(ownerId, promptId);
    if (!deleted) {
      res.status(404).json({ error: "Not Found", message: "Prompt not found" });
      return;
    }
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: "Internal Error", message: error.message });
  }
}

// ── GET /v1/agent/tasks ──

export async function handleListTasks(req: Request, res: Response): Promise<void> {
  const ownerId = getOwnerId(req);
  try {
    const tasks = await listTasks(ownerId);
    res.json({ success: true, data: tasks });
  } catch (error: any) {
    res.status(500).json({ error: "Internal Error", message: error.message });
  }
}

// ── GET /v1/agent/tasks/:id ──

export async function handleGetTask(req: Request, res: Response): Promise<void> {
  const ownerId = getOwnerId(req);
  const taskId = String(req.params.id);
  try {
    const task = await getTask(ownerId, taskId);
    if (!task) {
      res.status(404).json({ error: "Not Found", message: "Task not found" });
      return;
    }
    res.json({ success: true, data: task });
  } catch (error: any) {
    res.status(500).json({ error: "Internal Error", message: error.message });
  }
}

// ── POST /v1/agent/tasks ──

export async function handleCreateTask(req: Request, res: Response): Promise<void> {
  const ownerId = getOwnerId(req);
  const { promptId, name, portfolioId, listPortfolios, description, executionDays, executionHour, executionRepetition, taskPrompt, reasoningEffort } = req.body || {};
  if (!promptId) {
    res.status(400).json({ error: "Bad Request", message: "promptId is required" });
    return;
  }
  try {
    const task = await createTask(ownerId, { promptId, name, portfolioId, listPortfolios, description, executionDays, executionHour, executionRepetition, taskPrompt, reasoningEffort });
    startScheduler();

    await security.createAccessTokenForCollection({
      ownerId,
      collectionId: task._id.toString(),
      name: `Task:${task.name}`,
      permissions: [
        'execute_agent',
        'agents_task',
        'read_integrations'
      ],
      limitRequestMin: 10,
    });

    res.status(201).json({ success: true, data: { task } });
  } catch (error: any) {
    console.error("[handleCreateTask] Error:", error);
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
}

// ── PUT /v1/agent/tasks/:id ──

export async function handleUpdateTask(req: Request, res: Response): Promise<void> {
  const ownerId = getOwnerId(req);
  const taskId = String(req.params.id);
  const data = req.body || {};
  try {
    const task = await updateTask(ownerId, taskId, data);
    if (!task) {
      res.status(404).json({ error: "Not Found", message: "Task not found" });
      return;
    }
    res.json({ success: true, data: task });
  } catch (error: any) {
    res.status(400).json({ error: "Bad Request", message: error.message });
  }
}

// ── DELETE /v1/agent/tasks/:id ──

export async function handleDeleteTask(req: Request, res: Response): Promise<void> {
  const ownerId = getOwnerId(req);
  const taskId = String(req.params.id);
  try {
    const deleted = await deleteTask(ownerId, taskId);
    if (!deleted) {
      res.status(404).json({ error: "Not Found", message: "Task not found" });
      return;
    }

    await security.revokeAccessTokensByCollection(taskId);

    res.json({ success: true });
  } catch (error: any) {
    console.error("[handleDeleteTask] Error:", error);
    res.status(500).json({ error: "Internal Error", message: error.message });
  }
}

// ── GET /api/v1/task/status/stream ──

export async function handleTaskStatusStream(req: Request, res: Response): Promise<void> {
  const ownerId = getOwnerId(req);
  const taskId = String(req.query.taskId || "");
  if (!taskId) {
    res.status(400).json({ error: "Bad Request", message: "taskId query parameter is required" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  const sendEvent = (event: string, data: any) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const task = await getTask(ownerId, taskId);
    if (!task) {
      sendEvent("error", { message: "Task not found" });
      res.end();
      return;
    }

    sendEvent("status", { status: task.status, statusMessage: task.statusMessage, task });

    const pollInterval = setInterval(async () => {
      try {
        const current = await getTask(ownerId, taskId);
        if (!current) {
          sendEvent("error", { message: "Task deleted" });
          clearInterval(pollInterval);
          res.end();
          return;
        }
        sendEvent("status", { status: current.status, statusMessage: current.statusMessage, task: current });
        if (current.status === "success" || current.status === "failed") {
          sendEvent("complete", { status: current.status, statusMessage: current.statusMessage, task: current });
          clearInterval(pollInterval);
          res.end();
        }
      } catch (err: any) {
        sendEvent("error", { message: err.message });
        clearInterval(pollInterval);
        res.end();
      }
    }, 2000);

    req.on("close", () => {
      clearInterval(pollInterval);
    });
  } catch (error: any) {
    sendEvent("error", { message: error.message });
    res.end();
  }
}


