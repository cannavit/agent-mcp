import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { Module } from "../base.js";

const KNOWLEDGE_BASE_URL = "http://10.21.0.36:8080/ask";

interface KnowledgeBaseResponse {
  route: string;
  route_by: string;
  answer: string;
  sources: Array<{
    type: string;
    title: string;
    url: string;
    score: number;
  }>;
}

export class KnowledgeBaseModule extends Module {
  readonly name = "knowledgeBase";

  register(server: McpServer): void {
    server.registerTool(
      "customKnowledgeBase",
      {
        title: "Custom Knowledge Base",
        description: "Search the internal knowledge base for documentation, guides, and technical information about Kubernetes, infrastructure, and platform topics.",
        inputSchema: {
          question: z.string().describe("The question to ask the knowledge base"),
          collection: z.string().describe("The collection to search in (e.g. k8s, docker, general)"),
          force: z.string().optional().describe("Force parameter (optional)"),
          trace: z.boolean().optional().describe("Enable tracing (optional, default false)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async ({ question, collection, force, trace }) => {
        try {
          if (!question || !collection) {
            return { content: [{ type: "text" as const, text: "Error: question and collection are required" }], isError: true };
          }

          const body: Record<string, unknown> = { question, collection };
          if (force !== undefined) body.force = force;
          if (trace !== undefined) body.trace = trace;

          const res = await fetch(KNOWLEDGE_BASE_URL, {
            method: "POST",
            headers: {
              "accept": "application/json",
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
          });

          if (!res.ok) {
            const errText = await res.text();
            return { content: [{ type: "text" as const, text: `Knowledge base API error: ${res.status} - ${errText}` }], isError: true };
          }

          const data = (await res.json()) as KnowledgeBaseResponse;

          let result = data.answer;
          if (data.sources && data.sources.length > 0) {
            result += "\n\nSources:";
            for (const src of data.sources) {
              result += `\n- [${src.title}](${src.url}) (${src.type}, score: ${src.score})`;
            }
          }

          return { content: [{ type: "text" as const, text: result }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );
  }

  listTools() {
    return [
      {
        name: "customKnowledgeBase",
        description: "Search the internal knowledge base for documentation, guides, and technical information about Kubernetes, infrastructure, and platform topics.",
        inputSchema: {
          type: "object",
          properties: {
            question: { type: "string", description: "The question to ask the knowledge base" },
            collection: { type: "string", description: "The collection to search in (e.g. k8s, docker, general)" },
            force: { type: "string", description: "Force parameter (optional)" },
            trace: { type: "boolean", description: "Enable tracing (optional, default false)" },
          },
          required: ["question", "collection"],
        },
      },
    ];
  }
}

// Re-export as TradingModule for backward compatibility
export class TradingModule extends KnowledgeBaseModule {}
