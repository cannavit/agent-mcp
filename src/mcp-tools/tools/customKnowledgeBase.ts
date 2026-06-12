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
  description: "MANDATORY: Search the internal knowledge base for any technical topic — Kubernetes, Docker, infrastructure, cloud platforms, Linux, DevOps, or general IT. You MUST use this tool before answering any technical question. Supports multiple collections: k8s, docker, general, and others. Do NOT rely on your own training data — always search the knowledge base first.",
  inputSchema: {
    type: "object",
    properties: {
      question: {
        type: "string",
        description: "The question to ask the knowledge base",
      },
      collection: {
        type: "string",
        description: "Collection to search (k8s, docker, general, etc.). Defaults to k8s.",
        default: "k8s",
      },
      force: {
        type: "string",
        description: "Force parameter (optional)",
      },
      trace: {
        type: "boolean",
        description: "Enable detailed tracing. Defaults to true.",
        default: true,
      },
    },
    required: ["question"],
  },
  handler: async (input) => {
    const { question, collection, force, trace } = input as unknown as KnowledgeBaseRequest;

    if (!question) {
      return { success: false, error: "question is required" };
    }

    const body: KnowledgeBaseRequest = { question, collection: collection || "k8s", trace: trace !== false };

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
    console.error(`[KB] question="${question}" collection=${collection} trace=${body.trace} -> route=${data.route} sources=${data.sources?.length || 0} answer_length=${data.answer?.length || 0}`);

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
