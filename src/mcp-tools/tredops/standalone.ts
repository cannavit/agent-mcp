import { getTredOpsInfoByTopic } from "./reader.js";
import type { GetTredOpsInfoInput, TredOpsInfoToolDefinition, TredOpsInfoResult, SupportedTopic } from "./types.js";

const TOOL_DESCRIPTION = "Get information about TredOps trading platform, including sandbox features, portfolio management with AI, trading capabilities, and general platform information.";

export function getTredOpsInfoToolDefinition(): TredOpsInfoToolDefinition {
  return {
    type: "function",
    function: {
      name: "getTredOpsInfo",
      description: TOOL_DESCRIPTION,
      parameters: {
        type: "object",
        properties: {
          topic: {
            type: "string",
            description: 'Optional topic: "sandbox", "portfolio management", "trading", "ai", or "general"',
          },
        },
        required: [],
      },
    },
  };
}

export function getTredOpsInfo(input: GetTredOpsInfoInput): TredOpsInfoResult {
  try {
    const topic = input.topic as SupportedTopic | undefined;
    const data = getTredOpsInfoByTopic(topic);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

export function getTredOpsInfoForAgent(topic?: string): string {
  const result = getTredOpsInfo({ topic });
  if (!result.success) return `Error: ${result.error}`;
  return result.data ?? "No information available.";
}
