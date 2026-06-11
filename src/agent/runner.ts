import { getProviderModel } from "./utils/getProviderModel.js";
import { loadMemory, saveMemory, messagesForLLM } from "../memory/index.js";
import { buildForceSystemPrompt } from "../forceSystemPrompt.js";
import { extractKeyMetrics } from "./utils/summarizeToolResult.js";

interface RunCycleInput {
  ownerId: string;
  portfolioId: string;
  promptText: string;
  temperature: number;
  modelOverride?: string;
}

interface RunCycleResult {
  contentLength: number;
  turnCount: number;
}

export async function runAgentCycle(input: RunCycleInput): Promise<RunCycleResult> {
  const { getToolsAsOpenAIFormat, executeMCPTool } = await import("../mcp-tools/tools/index.js");
  const mcpTools = getToolsAsOpenAIFormat();

  const { ownerId, portfolioId, promptText, temperature, modelOverride } = input;

  const history = await loadMemory(portfolioId);
  const chatHistory = history.filter((m) => m.role === "user" || m.role === "assistant");

  const pm = await getProviderModel(portfolioId, "");
  if (modelOverride) pm.model = modelOverride;
  if (pm.model.endsWith(":free")) pm.model = pm.model.slice(0, -5);
  pm.temperature = temperature;

  const callLLM = buildCallLLM(pm);

  const messages: any[] = [
    { role: "system", content: promptText + "\n\n" + buildForceSystemPrompt({ portfolioId, tradeDate: new Date().toISOString(), tools: mcpTools }) },
    ...messagesForLLM(chatHistory),
    { role: "user", content: "Run the scheduled analysis cycle on my portfolio." },
  ];

  const allMessages: any[] = [
    ...history.map(toMemoryMsg),
    toMemoryMsg({ role: "user", content: "(scheduled run)" }),
  ];

  let turnCount = 0;
  const MAX_TURNS = 15;

  while (turnCount < MAX_TURNS) {
    const data = await callLLM(messages, mcpTools, false);
    const choice = data.choices?.[0];
    if (!choice) break;

    const msg = choice.message;
    messages.push(msg);
    allMessages.push(toMemoryMsg(msg));

    const toolCalls = parseContentToolCalls(msg);
    if (!toolCalls || toolCalls.length === 0) break;

    turnCount++;
    console.error(`[Runner] Turn ${turnCount}: ${toolCalls.length} tool(s)`);

    const results = await Promise.allSettled(
      toolCalls.map(async (tc: any) => {
        const result = await executeMCPTool(tc.name, tc.args, { portfolioId });
        return { tc, result };
      }),
    );

    for (const settled of results) {
      if (settled.status === "fulfilled") {
        const { tc, result } = settled.value;
        const rawStr = typeof result === "string" ? result : JSON.stringify(result);
        const resultStr = extractKeyMetrics(rawStr);
        messages.push({ role: "tool", tool_call_id: tc._id, content: resultStr });
        allMessages.push(toMemoryMsg({ role: "tool", tool_call_id: tc._id, content: resultStr }));
      } else {
        const tc = toolCalls[results.indexOf(settled)];
        const errMsg = `Error: ${settled.reason?.message || settled.reason}`;
        let recoveryMsg = errMsg;
        if (tc.name === "openOrder" && /already exists|exists for this botConfigId/i.test(errMsg)) {
          recoveryMsg = `openOrder failed: position already exists. Call runMonitoring() on this position instead. Error: ${settled.reason?.message}`;
        }
        messages.push({ role: "tool", tool_call_id: tc._id, content: recoveryMsg });
        allMessages.push(toMemoryMsg({ role: "tool", tool_call_id: tc._id, content: recoveryMsg }));
      }
    }
  }

  const lastMsg = messages[messages.length - 1];
  if (lastMsg?.content) {
    allMessages.push(toMemoryMsg({ role: "assistant", content: lastMsg.content }));
  }

  await saveMemory(portfolioId, allMessages, 10);

  return { contentLength: lastMsg?.content?.length || 0, turnCount };
}

function toMemoryMsg(msg: { role: string; content: string; tool_call_id?: string; name?: string }) {
  const m: any = { role: msg.role, content: msg.content || "", timestamp: new Date() };
  if (msg.tool_call_id) m.tool_call_id = msg.tool_call_id;
  if (msg.name) m.name = msg.name;
  return m;
}

function parseContentToolCalls(msg: any): Array<{ name: string; args: any; _id: string }> | null {
  if (msg.tool_calls && msg.tool_calls.length > 0) {
    return msg.tool_calls.map((tc: any) => ({
      name: tc.function?.name || tc.name,
      args: typeof tc.function?.arguments === "string" ? JSON.parse(tc.function.arguments) : (tc.function?.arguments || {}),
      _id: tc.id || `call_${tc.index || 0}`,
    }));
  }
  const xml = parseMinimaxToolCalls(msg.content || "");
  if (xml.length > 0) {
    return xml.map((c, i) => ({ ...c, _id: `call_${i}` }));
  }
  return null;
}

function parseMinimaxToolCalls(content: string): Array<{ name: string; args: Record<string, string> }> {
  const calls: Array<{ name: string; args: Record<string, string> }> = [];
  const invokeRe = /<invoke\s+name="([^"]+)"\s*>([\s\S]*?)<\/invoke>/g;
  let match;
  while ((match = invokeRe.exec(content)) !== null) {
    const name = match[1];
    const body = match[2];
    const args: Record<string, string> = {};
    const paramRe = /<parameter\s+name="([^"]+)"\s*>([\s\S]*?)<\/parameter>/g;
    let pmatch;
    while ((pmatch = paramRe.exec(body)) !== null) {
      args[pmatch[1]] = pmatch[2];
    }
    calls.push({ name, args });
  }
  return calls;
}

function buildCallLLM(pm: any) {
  return async (messages: any[], tools: any[], stream: boolean): Promise<any> => {
    const payload: any = {
      model: pm.model,
      messages,
      temperature: pm.temperature ?? 0.7,
      max_tokens: pm.maxTokens ?? 8192,
      stream,
    };
    if (pm.reasoningEffort) {
      payload.reasoning_effort = pm.reasoningEffort;
    }
    if (tools.length > 0) {
      payload.tools = tools;
      payload.tool_choice = "auto";
    }
    const llmUrl = `${pm.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    const res = await fetch(llmUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${pm.apiKey}` },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`LLM API error: ${res.status} - ${errText}`);
    }
    return stream ? res : res.json();
  };
}
