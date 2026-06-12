#!/usr/bin/env node

// ── Auth: must be set BEFORE importing MCP tools ──
const JWT = process.env.AUTH_TOKEN ||
  "JWT_REPLACED_2";
process.env.AUTH_SERVICES_SECRET = JWT;

// ── CLI args ──
let promptName = null;
let printOnly = false;
let streamMode = false;
const args = process.argv.slice(2);
let portfolioId = "6a03736961edd6a2362d0f97";
let userQuestion = "Analyze my portfolio and recommend actions";

const streamIdx = args.indexOf("--stream");
if (streamIdx !== -1) {
  streamMode = true;
  args.splice(streamIdx, 1);
}
const promptIdx = args.findIndex((a) => a === "--prompt");
if (promptIdx !== -1 && args[promptIdx + 1]) {
  promptName = args[promptIdx + 1];
  args.splice(promptIdx, 2);
}
const printIdx = args.indexOf("--print");
if (printIdx !== -1) {
  printOnly = true;
  args.splice(printIdx, 1);
}
const pidIdx = args.findIndex((a) => a === "--portfolioId" || a === "-p");
if (pidIdx !== -1 && args[pidIdx + 1]) {
  portfolioId = args[pidIdx + 1];
  args.splice(pidIdx, 2);
}
if (args.length > 0) {
  userQuestion = args.join(" ");
}

console.error(`Prompt:   ${promptName || "(default)"}`);
console.error(`Stream:   ${streamMode ? "yes" : "no"}`);
console.error(`Portfolio: ${portfolioId}`);
console.error(`Question:  ${userQuestion}\n`);

// ── Config ──
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://192.168.1.2:27017/AgentLLM?authSource=admin&directConnection=true";
const AGENT_MEMORY_MAX = parseInt(process.env.AGENT_MEMORY_MAX || "10", 10);
const API_KEY = "sk-or-v1-REPLACED_API_KEY";
const MODEL = "minimax/minimax-m2.5";
const LLM_API = "https://openrouter.ai/api/v1/chat/completions";

// ── Imports ──
import mongoose from "mongoose";
const { getToolsAsOpenAIFormat, executeMCPTool } = await import("./dist/mcp-tools/tools/index.js");
const { loadMemory, saveMemory, messagesForLLM } = await import("./dist/memory/index.js");
const { getPromptContent } = await import("./dist/prompts/index.js");

// ── Helpers ──
function buildPayload(messages, tools) {
  return {
    model: MODEL,
    messages,
    ...(tools.length ? { tools } : {}),
    reasoning: { effort: "high" },
    max_tokens: 8000,
  };
}

async function callLLM(messages, tools) {
  const res = await fetch(LLM_API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify(buildPayload(messages, tools)),
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  return res.json();
}

async function callLLMStream(messages, tools) {
  const res = await fetch(LLM_API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({ ...buildPayload(messages, tools), stream: true }),
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const toolAccum = {};
  let contentParts = [];
  let buffer = "";
  let finishReason = "stop";
  let lastChunk = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data: ")) continue;
      const data = trimmed.slice(6);
      if (data === "[DONE]") break;

      let chunk;
      try { chunk = JSON.parse(data); } catch { continue; }
      lastChunk = chunk;
      if (chunk.choices?.[0]?.finish_reason) finishReason = chunk.choices[0].finish_reason;
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) continue;

      if (delta.content) {
        process.stdout.write(delta.content);
        contentParts.push(delta.content);
      }

      if (delta.tool_calls) {
        for (const tc of delta.tool_calls) {
          if (!toolAccum[tc.index]) toolAccum[tc.index] = { id: "", name: "", args: "" };
          if (tc.id) toolAccum[tc.index].id = tc.id;
          if (tc.function?.name) toolAccum[tc.index].name = tc.function.name;
          if (tc.function?.arguments) toolAccum[tc.index].args += tc.function.arguments;
        }
      }
    }
  }

  const mergedContent = contentParts.join("");

  const toolCalls = Object.values(toolAccum)
    .filter(tc => tc.id)
    .map(tc => ({ id: tc.id, type: "function", function: { name: tc.name, arguments: tc.args } }));

  const msg = { role: "assistant", content: mergedContent };
  if (toolCalls.length) msg.tool_calls = toolCalls;

  console.log();

  return {
    choices: [{
      message: msg,
      finish_reason: toolCalls.length ? "tool_calls" : finishReason,
    }],
  };
}

function toMemoryMsg(msg) {
  const m = { role: msg.role, content: msg.content || "", timestamp: new Date() };
  if (msg.tool_call_id) m.tool_call_id = msg.tool_call_id;
  if (msg.name) m.name = msg.name;
  return m;
}

// ── Main ──
async function main() {
  // Connect MongoDB
  console.error("Connecting to MongoDB...");
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  console.error("Connected.\n");

  // Quick DB check
  try {
    const admin = mongoose.connection.db.admin();
    const info = await admin.serverInfo();
    console.error(`MongoDB: ${info.version}\n`);
  } catch (_) {
    // ignore
  }

  // Load memory
  const history = await loadMemory(portfolioId);
  if (history.length > 0) {
    console.error(`Loaded ${history.length} messages from memory\n`);
  }

  const tools = getToolsAsOpenAIFormat();
  console.error(`Loaded ${tools.length} MCP tools\n`);

  // Build system prompt
  let systemContent;
  if (promptName) {
    const promptText = getPromptContent(promptName, { portfolioId });
    if (!promptText) {
      console.error(`Unknown prompt: "${promptName}". Available: portfolio-analyzer, technical-analysis-expert, signal-analysis`);
      await mongoose.disconnect();
      process.exit(1);
    }
    if (printOnly) {
      console.log(promptText);
      await mongoose.disconnect();
      return;
    }
    systemContent = promptText;
  } else {
    systemContent = `You are a portfolio analysis assistant.\nPortfolio ID: ${portfolioId}\nYou have access to MCP tools for trading data.\nAnalyze positions, market data, and provide clear recommendations.`;
  }
  const systemMsg = { role: "system", content: systemContent };

  const messages = [systemMsg, ...messagesForLLM(history), { role: "user", content: userQuestion }];

  // Track all messages for memory persistence
  const allMessages = [...history.map(toMemoryMsg), toMemoryMsg({ role: "user", content: userQuestion })];

  let turnCount = 0;

  while (true) {
    const data = streamMode ? await callLLMStream(messages, tools) : await callLLM(messages, tools);
    const choice = data.choices?.[0];
    if (!choice) break;

    const msg = choice.message;
    messages.push(msg);
    allMessages.push(toMemoryMsg(msg));

    if (choice.finish_reason !== "tool_calls" || !msg.tool_calls) {
      if (!streamMode) console.log(msg.content || "[no content]");
      break;
    }

    // ── PARALLEL tool execution ──
    const toolCalls = msg.tool_calls;
    turnCount++;
    console.error(`\n── Turn ${turnCount}: ${toolCalls.length} tool call(s) ──`);

    const results = await Promise.allSettled(
      toolCalls.map(async (tc) => {
        const { name, arguments: argsStr } = tc.function;
        const args = JSON.parse(argsStr);
        console.error(`  ⏳ ${name}(${JSON.stringify(args)})`);

        const result = await executeMCPTool(name, args, { portfolioId });
        return { tc, result };
      }),
    );

    for (const settled of results) {
      if (settled.status === "fulfilled") {
        const { tc, result } = settled.value;
        const resultStr = typeof result === "string" ? result : JSON.stringify(result);
        messages.push({ role: "tool", tool_call_id: tc.id, content: resultStr });
        allMessages.push(toMemoryMsg({ role: "tool", tool_call_id: tc.id, content: resultStr }));
        console.error(`  ✅ ${tc.function.name} done (${resultStr.length} chars)`);
      } else {
        const tc = toolCalls[results.indexOf(settled)];
        const errMsg = `Error: ${settled.reason?.message || settled.reason}`;
        messages.push({ role: "tool", tool_call_id: tc.id, content: errMsg });
        allMessages.push(toMemoryMsg({ role: "tool", tool_call_id: tc.id, content: errMsg }));
        console.error(`  ❌ ${tc.function.name}: ${settled.reason?.message}`);
      }
    }
  }

  // Save memory
  await saveMemory(portfolioId, allMessages, AGENT_MEMORY_MAX);
  console.error(`\nMemory saved (${Math.min(allMessages.length, AGENT_MEMORY_MAX)} entries)`);

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
