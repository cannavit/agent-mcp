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
import { listPrompts } from "../prompts/index.js";
import { handleChat, handleGetChat, handleChatPlayground } from "../agent/chat.js";
import { handleAvailableModels } from "../agent/modelsHandler.js";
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
import { startScheduler } from "../prompts/scheduler.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const baseSpec = JSON.parse(readFileSync(join(__dirname, "../docs/openapi.json"), "utf-8"));

let transport: StreamableHTTPServerTransport;

function buildOpenApiSpec(): any {
  const spec = JSON.parse(JSON.stringify(baseSpec));

  const prompts = listPrompts();
  for (const pathKey of Object.keys(spec.paths)) {
    for (const methodKey of Object.keys(spec.paths[pathKey])) {
      const params = spec.paths[pathKey][methodKey].parameters;
      if (params) {
        for (const param of params) {
          if (param.name === "prompt") {
            param.schema.enum = prompts.map((p) => p.name);
            param.description = `Prompt template name. Available: ${prompts.map((p) => `${p.name} — ${p.description}`).join("; ")}`;
          }
        }
      }
    }
  }

  spec.tags.push({ name: "Agent", description: "Agent chat endpoints" });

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
    customSiteTitle: "TredOps MCP API",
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

  app.post("/v1/agent/chat", security.unifiedAuth, handleChat);
  app.get("/v1/agent/chat", security.unifiedAuth, handleGetChat);
  app.post("/v1/agent/chat/playground", security.unifiedAuth, handleChatPlayground);

  // ── Available models from provider ──
  app.get("/api/agent-flow/available-models", security.unifiedAuth, handleAvailableModels);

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

  // ── Access Token CRUD ──
  app.use("/api/integrations", security.accessTokenRoutes);

  // Start background scheduler
  startScheduler();

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("[MCP Transport Error]", err);
    res.status(500).json({
      error: "Internal Server Error",
      message: err?.message || "An unexpected error occurred",
    });
  });

  return app;
}

export async function startStdioServer(mcpServer: McpServerWithTools): Promise<void> {
  const transport = new StdioServerTransport();
  await mcpServer.connect(transport);
}
