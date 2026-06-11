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
import { handleChatPlayground } from "../agent/chat.js";
import integrationRouter from "../routes/integration.routes.js";
import { errorHandler } from "../common/errors.js";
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
  app.use(express.json({
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  }));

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

  // ── Integration / Chat Settings / Available Models ──
  app.use(integrationRouter);

  // ── Custom prompts CRUD ──
  app.get("/v1/agent/prompts", security.unifiedAuth, handleListPrompts);
  app.get("/v1/agent/prompt", security.unifiedAuth, handleGetPrompt);
  app.post("/v1/agent/prompts", security.unifiedAuth, handleCreatePrompt);
  app.put("/v1/agent/prompts/:id", security.unifiedAuth, handleUpdatePrompt);
  app.delete("/v1/agent/prompts/:id", security.unifiedAuth, handleDeletePrompt);

  // ── Scheduled tasks CRUD ──
  app.get("/v1/agent/tasks", security.unifiedAuth, handleListTasks);
  app.get("/v1/agent/tasks/:id", security.unifiedAuth, handleGetTask);
  app.post("/v1/agent/tasks", security.unifiedAuth, handleCreateTask);
  app.put("/v1/agent/tasks/:id", security.unifiedAuth, handleUpdateTask);
  app.delete("/v1/agent/tasks/:id", security.unifiedAuth, handleDeleteTask);

  // ── Task status SSE stream ──
  app.get("/api/v1/task/status/stream", security.unifiedAuth, handleTaskStatusStream);

  app.use(errorHandler);

  return app;
}

export async function startStdioServer(mcpServer: McpServerWithTools): Promise<void> {
  const transport = new StdioServerTransport();
  await mcpServer.connect(transport);
}
