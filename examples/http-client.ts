#!/usr/bin/env node
import "dotenv/config";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

async function main() {
  const client = new Client(
    { name: "backend-client", version: "1.0.0" },
    { capabilities: {} },
  );

  const transport = new StreamableHTTPClientTransport({
    url: new URL(`http://${process.env.HOST || "localhost"}:${process.env.PORT || 5010}/`),
    headers: {
      Authorization: `Bearer ${process.env.AUTH_SERVICES_SECRET}`,
    },
  });

  await client.connect(transport);
  console.log("✓ Connected to MCP server via HTTP\n");

  const toolsResult = await client.listTools();
  console.log(`Tools (${toolsResult.tools.length}):`);
  for (const t of toolsResult.tools) {
    console.log(`  - ${t.name}: ${t.description || "—"}`);
  }

  console.log("\n--- getAgentLLMInfo(general) ---");
  const info = await client.callTool({
    name: "getAgentLLMInfo",
    arguments: { topic: "general" },
  });
  console.log(formatResult(info));

  await client.close();
  console.log("\n✓ Test passed");
}

function formatResult(result: any): string {
  if (result.content) {
    return (result.content as Array<{ text?: string }>)
      .map((c: any) => c.text || JSON.stringify(c))
      .join("\n");
  }
  return JSON.stringify(result, null, 2);
}

main().catch((err) => {
  console.error("✗ Test failed:", err);
  process.exit(1);
});