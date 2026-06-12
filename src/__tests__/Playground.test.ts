import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

vi.hoisted(() => {
  process.env.AUTH_INTEGRATION = "http://127.0.0.1:18999";
});

import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

const MONGODB_URI = process.env.DATABASE_URL || "mongodb://192.168.1.2:27017/AgentLLM?authSource=admin&directConnection=true";

let httpServer: any;
let baseUrl: string;
let integrationId: string;
let integrationDoc: any;

beforeAll(async () => {
  const originalFetch = global.fetch.bind(global);

  vi.spyOn(global, "fetch").mockImplementation(async (url: any, options?: any) => {
    const urlStr = typeof url === "string" ? url : (url as URL).toString();

    if (urlStr.includes("/api/integrations/") && integrationDoc) {
      return new Response(JSON.stringify({ data: integrationDoc }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return originalFetch(url, options);
  });

  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });

  const { createApp } = await import("../mcp/transport.js");

  const mcpServer = new McpServer({ name: "test", version: "1.0.0" });
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
  });
  await (mcpServer as any).connect(transport);

  const app = createApp(mcpServer as any, transport);

  await new Promise<void>((resolve) => {
    httpServer = app.listen(0, () => {
      const addr = httpServer.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  if (httpServer) {
    await new Promise<void>((resolve) => httpServer.close(resolve));
  }
  await mongoose.disconnect();
});

describe("Playground API", () => {
  it("should create an integration and call the playground with MCP tools", async () => {
    // Step 1: Create integration via API
    const createRes = await fetch(`${baseUrl}/v1/integrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: "ollama",
        config: {
          URL: "http://192.168.1.212:11434/v1",
          SECRET_API_KEY: "ollama",
        },
      }),
    });

    expect(createRes.status).toBe(201);
    const createData = await createRes.json();
    expect(createData.success).toBe(true);
    expect(createData.data._id).toBeDefined();

    integrationId = createData.data._id;
    integrationDoc = createData.data;

    // Step 2: Call playground
    const playgroundRes = await fetch(`${baseUrl}/v1/agent/chat/playground`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: "Explica qué es Kubernetes y cómo funciona su arquitectura de forma detallada. Usa la herramienta customKnowledgeBase si necesitas información adicional.",
        systemPrompt: "Eres un experto en Kubernetes y plataformas cloud. Responde en español.",
        integrationId,
        model: "gpt-oss-20b",
        temperature: 0.3,
      }),
    });

    expect(playgroundRes.status).toBe(200);
    const playgroundData = await playgroundRes.json();

    expect(playgroundData.success).toBe(true);
    expect(playgroundData.data).toBeDefined();
    expect(playgroundData.data.response).toBeDefined();
    expect(typeof playgroundData.data.response).toBe("string");
    expect(playgroundData.data.response.length).toBeGreaterThan(0);

    const responseLower = playgroundData.data.response.toLowerCase();
    const hasKubernetes = responseLower.includes("kubernetes") || responseLower.includes("k8s");
    expect(hasKubernetes).toBe(true);

    expect(playgroundData.data.model).toBe("gpt-oss-20b");
    expect(playgroundData.data.history).toBeDefined();
    expect(Array.isArray(playgroundData.data.history)).toBe(true);

    if (playgroundData.data.toolResults) {
      console.error(`[Test] MCP tools used: ${playgroundData.data.toolResults.length} tool(s)`);
    } else {
      console.error(`[Test] No MCP tools were used`);
    }
  }, 300000);
});
