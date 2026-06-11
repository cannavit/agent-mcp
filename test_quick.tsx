#!/usr/bin/env node
/// <reference types="node" />

import { getToolsAsOpenAIFormat, executeMCPTool } from "./src/mcp-tools/tools/index.js";

const API_KEY = "sk-or-v1-REPLACED_API_KEY";
const MODEL = "minimax/minimax-m2.5";
const API_URL = "https://openrouter.ai/api/v1/chat/completions";

const JWT = "Bearer JWT_REPLACED_1";

interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

function buildPayload(messages: any[], tools: any[]) {
  return {
    model: MODEL,
    messages,
    ...(tools.length ? { tools } : {}),
    reasoning: { effort: "high" },
    max_tokens: 8000,
  };
}

async function main() {
  const question = process.argv[2] || "Analyze my portfolio and recommend actions";

  const tools = getToolsAsOpenAIFormat();
  console.error(`Loaded ${tools.length} MCP tools\n`);

  const messages: any[] = [{ role: "user", content: question }];

  while (true) {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${API_KEY}`,
      },
      body: JSON.stringify(buildPayload(messages, tools)),
    });

    if (!res.ok) {
      throw new Error(`API ${res.status}: ${await res.text()}`);
    }

    const data = await res.json();
    const choice = data.choices?.[0];
    if (!choice) break;

    const msg = choice.message;
    messages.push(msg);

    if (choice.finish_reason !== "tool_calls" || !msg.tool_calls) {
      console.log(msg.content || "[no content]");
      break;
    }

    for (const tc of msg.tool_calls as ToolCall[]) {
      const { name, arguments: argsStr } = tc.function;
      const args = JSON.parse(argsStr);
      console.error(`\n🔧 ${name}(${JSON.stringify(args)})`);

      try {
        const result = await executeMCPTool(name, args, {
          portfolioId: "6a086c0d56ba99b7b652e913",
        });
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: typeof result === "string" ? result : JSON.stringify(result),
        });
        console.error(`   ✅ done`);
      } catch (err: any) {
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: `Error: ${err.message}`,
        });
        console.error(`   ❌ ${err.message}`);
      }
    }
  }
}

main().catch(console.error);
