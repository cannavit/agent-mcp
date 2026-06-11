import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Module } from "../modules/base.js";
import { registerPrompts } from "../prompts/index.js";

export interface McpServerWithTools extends McpServer {
  listRegisteredTools(): { name: string; description?: string; inputSchema: object }[];
}

export function createMcpServer(modules: Module[]): McpServerWithTools {
  const server = new McpServer({
    name: "tredops-mcp-server",
    version: "1.0.0",
  });

  for (const mod of modules) {
    mod.register(server);
  }

  registerPrompts(server);

  const wrapped = server as McpServerWithTools;
  wrapped.listRegisteredTools = () => {
    return modules.flatMap(m => m.listTools?.() ?? []);
  };

  return wrapped;
}
