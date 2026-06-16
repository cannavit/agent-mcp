import express from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import security from "../auth/security.js";
import type { McpServerWithTools } from "./server.js";
import swaggerUi from "swagger-ui-express";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { handleChatPlayground, handleAgentChatGet, handleAgentChatPost } from "../agent/chat.js";
import authRouter from "../routes/auth.routes.js";
import integrationRouter from "../routes/integration.routes.js";
import agentSettingsRouter from "../routes/agentSettings.routes.js";
import { errorHandler } from "../common/errors.js";
import { type SchedulerInstance, setupScheduler } from "../scheduler/index.js";
import {
  listSchedulerTasks,
  getSchedulerTask,
  createSchedulerTask,
  updateSchedulerTask,
  deleteSchedulerTask,
} from "../scheduler/schedulerTaskHandler.js";
import {
  handleListPrompts,
  handleGetPrompt,
  handleCreatePrompt,
  handleUpdatePrompt,
  handleDeletePrompt,
  handleListTasks,
  handleGetTask,
  handleCreateTask,
  handleUpdateTask,
  handleDeleteTask,
  handleTaskStatusStream,
} from "../agent/promptsHandler.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const baseSpec = JSON.parse(readFileSync(join(__dirname, "../docs/openapi.json"), "utf-8"));

let transport: StreamableHTTPServerTransport;
let scheduler: SchedulerInstance | null = null;

function buildOpenApiSpec(): any {
  const spec = JSON.parse(JSON.stringify(baseSpec));
  return spec;
}

export async function createTransport(): Promise<StreamableHTTPServerTransport> {
  return new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
  });
}

export function createApp(mcpServer: McpServerWithTools, mcpTransport: StreamableHTTPServerTransport): express.Application {
  transport = mcpTransport;
  const app = express();

  app.use(cors({ origin: "*", exposedHeaders: ["Mcp-Session-Id"] }));
  app.use((req, _res, next) => {
    console.error(`[API] ${req.method} ${req.path}`);
    next();
  });
  app.use((req, _res, next) => {
    const ct = req.headers["content-type"] || "";
    if (ct.startsWith("text/plain")) {
      req.headers["content-type"] = "application/json";
    }
    next();
  });
  app.use(express.json({
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  }));

  // ── Auth Routes ──
  app.use(authRouter);

  const openapiSpec = buildOpenApiSpec();
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openapiSpec, {
    customCss: ".swagger-ui .topbar { display: none }",
    customSiteTitle: "Knowledge Base MCP API",
    swaggerOptions: { persistAuthorization: true },
  }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString(), transport: "http" });
  });

  app.get("/tools", security.unifiedAuth, (_req, res) => {
    const tools = mcpServer.listRegisteredTools();
    res.json({ tools });
  });

  app.post("/", security.unifiedAuth, async (req, res, next) => {
    try {
      await transport.handleRequest(req as any, res as any, req.body);
    } catch (err) {
      next(err);
    }
  });

  app.get("/", security.unifiedAuth, async (req, res, next) => {
    try {
      await transport.handleRequest(req as any, res as any);
    } catch (err) {
      next(err);
    }
  });

  app.delete("/", security.unifiedAuth, async (req, res, next) => {
    try {
      await transport.handleRequest(req as any, res as any);
    } catch (err) {
      next(err);
    }
  });

  app.post("/v1/agent/chat/playground", security.unifiedAuth, handleChatPlayground);

  // ── Agent Chat (frontend-compatible) ──
  app.get("/v1/agent/chat", security.unifiedAuth, handleAgentChatGet);
  app.post("/v1/agent/chat", security.unifiedAuth, handleAgentChatPost);

  // Legacy /api/agent/chat aliases
  app.get("/api/agent/chat", security.unifiedAuth, handleAgentChatGet);
  app.post("/api/agent/chat", security.unifiedAuth, handleAgentChatPost);

  // ── Agent Settings ──
  app.use(agentSettingsRouter);

  // ── Integration / Chat Settings / Available Models ──
  app.use(integrationRouter);

  // ── Custom prompts CRUD ──
  app.get("/v1/agent/prompts", security.unifiedAuth, handleListPrompts);
  app.get("/v1/agent/prompt", security.unifiedAuth, handleGetPrompt);
  app.post("/v1/agent/prompts", security.unifiedAuth, handleCreatePrompt);
  app.put("/v1/agent/prompts/:id", security.unifiedAuth, handleUpdatePrompt);
  app.delete("/v1/agent/prompts/:id", security.unifiedAuth, handleDeletePrompt);
  // Legacy aliases
  app.get("/api/agent/prompts", security.unifiedAuth, handleListPrompts);
  app.post("/api/agent/prompts", security.unifiedAuth, handleCreatePrompt);
  app.put("/api/agent/prompts/:id", security.unifiedAuth, handleUpdatePrompt);
  app.delete("/api/agent/prompts/:id", security.unifiedAuth, handleDeletePrompt);

  // ── Scheduled tasks CRUD ──
  app.get("/v1/agent/tasks", security.unifiedAuth, handleListTasks);
  app.get("/v1/agent/tasks/:id", security.unifiedAuth, handleGetTask);
  app.post("/v1/agent/tasks", security.unifiedAuth, handleCreateTask);
  app.put("/v1/agent/tasks/:id", security.unifiedAuth, handleUpdateTask);
  app.delete("/v1/agent/tasks/:id", security.unifiedAuth, handleDeleteTask);

  // ── Task status SSE stream ──
  app.get("/api/v1/task/status/stream", security.unifiedAuth, handleTaskStatusStream);

  // ── HTTP Scheduler Task CRUD ──
  app.get("/v1/scheduler-task", security.unifiedAuth, listSchedulerTasks);
  app.get("/v1/scheduler-task/:id", security.unifiedAuth, getSchedulerTask);
  app.post("/v1/scheduler-task", security.unifiedAuth, createSchedulerTask);
  app.put("/v1/scheduler-task/:id", security.unifiedAuth, updateSchedulerTask);
  app.delete("/v1/scheduler-task/:id", security.unifiedAuth, deleteSchedulerTask);

  scheduler = setupScheduler(app, "/dash");

  app.use(errorHandler);

  return app;
}

export async function shutdownScheduler(): Promise<void> {
  if (scheduler) {
    await scheduler.shutdown();
    scheduler = null;
  }
}

export async function startStdioServer(mcpServer: McpServerWithTools): Promise<void> {
  const transport = new StdioServerTransport();
  await mcpServer.connect(transport);
}
