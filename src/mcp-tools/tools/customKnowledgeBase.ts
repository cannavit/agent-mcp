import type { MCPTool } from "./types.js";

const KNOWLEDGE_BASE_URL = "http://10.21.0.36:8080/ask";

interface KnowledgeBaseRequest {
  question: string;
  collection: string;
  force?: string;
  trace?: boolean;
}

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

export const customKnowledgeBaseTool: MCPTool = {
  name: "customKnowledgeBase",
  description: "Search the internal knowledge base for documentation, guides, and technical information about Kubernetes, infrastructure, and platform topics.",
  inputSchema: {
    type: "object",
    properties: {
      question: {
        type: "string",
        description: "The question to ask the knowledge base",
      },
      collection: {
        type: "string",
        description: "The collection to search in (e.g. k8s, docker, general)",
      },
      force: {
        type: "string",
        description: "Force parameter (optional)",
      },
      trace: {
        type: "boolean",
        description: "Enable tracing (optional, default false)",
      },
    },
    required: ["question", "collection"],
  },
  handler: async (input) => {
    const { question, collection, force, trace } = input as unknown as KnowledgeBaseRequest;

    if (!question || !collection) {
      return { success: false, error: "question and collection are required" };
    }

    const body: KnowledgeBaseRequest = { question, collection };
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
      throw new Error(`Knowledge base API error: ${res.status} - ${errText}`);
    }

    const data = (await res.json()) as KnowledgeBaseResponse;

    let result = data.answer;
    if (data.sources && data.sources.length > 0) {
      result += "\n\nSources:";
      for (const src of data.sources) {
        result += `\n- [${src.title}](${src.url}) (${src.type}, score: ${src.score})`;
      }
    }

    return result;
  },
};

export const customKnowledgeBaseDefinition = {
  name: customKnowledgeBaseTool.name,
  description: customKnowledgeBaseTool.description,
  inputSchema: customKnowledgeBaseTool.inputSchema,
};
