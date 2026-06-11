export type SupportedTopic = "sandbox" | "portfolio management" | "trading" | "ai" | "general";

export interface GetTredOpsInfoInput {
  topic?: SupportedTopic | string;
}

export interface TredOpsInfoToolDefinition {
  type: "function";
  function: {
    name: "getTredOpsInfo";
    description: string;
    parameters: {
      type: "object";
      properties: {
        topic: { type: "string"; description: string };
      };
      required: [];
    };
  };
}

export interface TredOpsSection {
  title: string;
  topic: SupportedTopic;
  content: string;
}

export interface TredOpsInfoResult {
  success: boolean;
  data?: string;
  error?: string;
}
