import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { config } from "../config/index.js";
import { getProviderModel, getPlaygroundProviderModel } from "./utils/getProviderModel.js";
import { getBuiltinPromptById } from "../prompts/index.js";
import { getPromptById } from "../prompts/services.js";
import { loadMemory, saveMemory, messagesForLLM, AgentMemory } from "../memory/index.js";
import type { IMemoryMessage } from "../memory/agentMemory.js";
import { calculateTokenCost } from "./costCalculatorAi.js";
import { getModelsDb } from "./utils/modelsDb.js";
import { buildForceSystemPrompt, extractOrGenerateTradeDate } from "../forceSystemPrompt.js";

interface ChatQuery {
  portfolioId: string;
  promptId: string;
  stream: string;
  historyMessages: string;
  model: string;
  includeChatResponse: string;
  mode?: string;
  reasoningEffort?: string;
}

interface ChatBody {
  message: string;
}

function toMemoryMsg(msg: { role: string; content: string; tool_call_id?: string; name?: string; _id?: string }) {
  const m: any = { role: msg.role, content: msg.content || "", timestamp: new Date() };
  if (msg.tool_call_id) m.tool_call_id = msg.tool_call_id;
  if (msg.name) m.name = msg.name;
  return m;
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

function buildCallLLM(pm: { baseUrl: string; model: string; apiKey: string; temperature: number; maxTokens: number; reasoningEffort?: string }) {
  return async (messages: any[], tools: any[], stream: boolean): Promise<any> => {
    const payload: any = {
      model: pm.model,
      messages,
      temperature: pm.temperature,
      max_tokens: pm.maxTokens,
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
    console.error(`[LLM] POST ${llmUrl} model=${pm.model} reasoning_effort=${payload.reasoning_effort} messages=${messages.length} tools=${tools.length} stream=${stream}`);
    const start = Date.now();
    const res = await fetch(llmUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${pm.apiKey}` },
      body: JSON.stringify(payload),
    });
    const elapsed = Date.now() - start;
    console.error(`[LLM] Response ${res.status} in ${elapsed}ms`);
    if (!res.ok) {
      const errText = await res.text();
      console.error(`[LLM] ERROR ${res.status}: ${errText.slice(0, 500)}`);
      throw new Error(`LLM API error: ${res.status} - ${errText}`);
    }
    return stream ? res : res.json();
  };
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

export async function handleChat(req: Request, res: Response): Promise<void> {
  const authToken = req.headers.authorization?.slice(7);
  if (!authToken) {
    res.status(401).json({ error: "Unauthorized", message: "Missing auth token" });
    return;
  }

  const q = req.query as unknown as ChatQuery;
  const portfolioId = q.portfolioId?.trim();
  const promptId = q.promptId?.trim();
  const streamMode = q.stream === "true";
  const historyMessages = parseInt(q.historyMessages || "30", 30);
  const modelOverride = q.model?.trim() || "";
  const includeChatResponse = q.includeChatResponse !== "false";
  const mode = q.mode?.trim() as "plan" | "trading" | "autonomous-execution" | undefined;
  const reasoningEffortQuery = q.reasoningEffort?.trim() || "";

  if (!portfolioId) {
    res.status(400).json({ error: "Bad Request", message: "portfolioId is required" });
    return;
  }
  if (!promptId) {
    res.status(400).json({ error: "Bad Request", message: "promptId is required" });
    return;
  }

  const body = req.body as ChatBody;
  const userMessage = body?.message?.trim();
  if (!userMessage) {
    res.status(400).json({ error: "Bad Request", message: "message is required in body" });
    return;
  }

  const ownerId = req.user?.sub || "";

  try {
    console.error(`[AgentChat] Resolving provider model...`);
    const pm = await getProviderModel(portfolioId, authToken);
    if (modelOverride) {
      console.error(`[AgentChat] Overriding model: ${pm.model} -> ${modelOverride}`);
      pm.model = modelOverride;
    }
    if (reasoningEffortQuery) {
      console.error(`[AgentChat] Overriding reasoningEffort: ${pm.reasoningEffort} -> ${reasoningEffortQuery}`);
      pm.reasoningEffort = reasoningEffortQuery;
    }

    if (pm.model.endsWith(":free")) {
      const stripped = pm.model.slice(0, -5);
      console.error(`[AgentChat] Stripping :free suffix: ${pm.model} -> ${stripped}`);
      pm.model = stripped;
    }

    console.error(`[AgentChat] model=${pm.model} baseUrl=${pm.baseUrl} stream=${streamMode} promptId=${promptId}`);

    const history = await loadMemory(portfolioId);
    if (history.length > 0) {
      console.error(`[AgentChat] Loaded ${history.length} messages from memory`);
    }

    let promptResult = getBuiltinPromptById(promptId);
    if (!promptResult) {
      const custom = await getPromptById(ownerId, promptId);
      if (custom) {
        let content = custom.content;
        if (portfolioId) content = content.replace(/\{\{portfolioId\}\}/g, portfolioId);
        promptResult = { content, temperature: custom.temperature ?? 0.6 } as any;
      }
    }
    if (!promptResult) {
      res.status(400).json({ error: "Bad Request", message: `Unknown promptId: "${promptId}"` });
      return;
    }
    if (promptResult.temperature) {
      pm.temperature = promptResult.temperature;
    }

    const { getToolsAsOpenAIFormat, executeMCPTool } = await import("../mcp-tools/tools/index.js");
    const mcpTools = getToolsAsOpenAIFormat();
    console.error(`[AgentChat] Loaded ${mcpTools.length} MCP tools`);

    const callLLM = buildCallLLM(pm);
    const chatHistory = history.filter((m) => m.role === "user" || m.role === "assistant");

    const messages: any[] = [
      { role: "system", content: promptResult.content + "\n\n" + buildForceSystemPrompt({ portfolioId, tradeDate: extractOrGenerateTradeDate(userMessage), tools: mcpTools, mode }) },
      ...messagesForLLM(chatHistory),
      { role: "user", content: userMessage },
    ];
    const allMessages: any[] = [
      ...history.map(toMemoryMsg),
      toMemoryMsg({ role: "user", content: userMessage }),
    ];

    if (streamMode) {
      await handleStream(req, res, callLLM, mcpTools, messages, allMessages, pm, portfolioId, historyMessages, executeMCPTool, authToken);
      return;
    }

    let finalContent = "";
    let turnCount = 0;
    const MAX_TURNS = 5;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    while (turnCount < MAX_TURNS) {
      const data = await callLLM(messages, mcpTools, false);
      const choice = data.choices?.[0];
      if (!choice) break;
      if (data.usage) {
        totalInputTokens += data.usage.prompt_tokens || 0;
        totalOutputTokens += data.usage.completion_tokens || 0;
      }

      const msg = choice.message;
      messages.push(msg);
      allMessages.push(toMemoryMsg(msg));

      const toolCalls = parseContentToolCalls(msg);
      if (!toolCalls || toolCalls.length === 0) {
        finalContent = msg.content || "";
        break;
      }

      turnCount++;
      console.error(`\n── Turn ${turnCount}: ${toolCalls.length} tool call(s) ──`);

      const rawResults = await Promise.allSettled(
        toolCalls.map(async (tc: any) => {
          console.error(`  ⏳ ${tc.name}(${JSON.stringify(tc.args)})`);
          const result = await executeMCPTool(tc.name, tc.args, { portfolioId, authToken });
          return { tc, result };
        }),
      );

      for (const settled of rawResults) {
        if (settled.status === "fulfilled") {
          const { tc, result } = settled.value;
          const resultStr = typeof result === "string" ? result : JSON.stringify(result);
          messages.push({ role: "tool", tool_call_id: tc._id, content: resultStr });
          allMessages.push(toMemoryMsg({ role: "tool", tool_call_id: tc._id, content: resultStr }));
          console.error(`  ✅ ${tc.name} done (${resultStr.length} chars)`);
        } else {
          const tc = toolCalls[rawResults.indexOf(settled)];
          const errMsg = `Error: ${settled.reason?.message || settled.reason}`;
          messages.push({ role: "tool", tool_call_id: tc._id, content: errMsg });
          allMessages.push(toMemoryMsg({ role: "tool", tool_call_id: tc._id, content: errMsg }));
          console.error(`  ❌ ${tc.name}: ${settled.reason?.message}`);
        }
      }
    }

    if (turnCount >= MAX_TURNS) {
      finalContent = messages[messages.length - 1]?.content || "(max turns reached)";
    }

    console.error(`[AgentChat] Final response ${finalContent.length} chars`);

    if (finalContent) {
      allMessages.push(toMemoryMsg({ role: "assistant", content: finalContent }));
    }

    console.error(`[AgentChat] Saving memory (${Math.min(allMessages.length, historyMessages)} entries)`);
    await saveMemory(portfolioId, allMessages, historyMessages);
    console.error(`[AgentChat] Done`);

    if (includeChatResponse) {
      const cost = await calculateTokenCost(pm.model, totalInputTokens, totalOutputTokens);
      res.json({ success: true, data: { message: finalContent, model: pm.model, cost } });
    } else {
      res.json({ success: true });
    }

  } catch (error: any) {
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal Error", message: error.message });
    } else {
      try { res.write(`data: {"error":"${error.message}"}\n\n`); res.end(); } catch {}
    }
  }
}

export async function handleGetChat(req: Request, res: Response): Promise<void> {
  const authToken = req.headers.authorization?.slice(7);
  if (!authToken) {
    res.status(401).json({ error: "Unauthorized", message: "Missing auth token" });
    return;
  }

  const portfolioId = (req.query.portfolioId as string)?.trim();
  if (!portfolioId) {
    res.status(400).json({ error: "Bad Request", message: "portfolioId is required" });
    return;
  }

  try {
    const doc = await AgentMemory.findOne({ portfolioId }).lean();

    if (!doc) {
      res.json({ success: true, data: { portfolioId, messages: [] } });
      return;
    }

    res.json({ success: true, data: { portfolioId: doc.portfolioId, messages: doc.messages, createdAt: doc.createdAt, updatedAt: doc.updatedAt } });
  } catch (error: any) {
    res.status(500).json({ error: "Internal Error", message: error.message });
  }
}

async function handleStream(
  req: Request,
  res: Response,
  callLLM: any,
  mcpTools: any[],
  messages: any[],
  allMessages: any[],
  pm: any,
  portfolioId: string,
  historyMessages: number,
  executeMCPTool: any,
  authToken: string,
) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  let turnCount = 0;
  const MAX_TURNS = 5;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;

  try {
    while (turnCount < MAX_TURNS) {
      const streamRes = await callLLM(messages, mcpTools, true);
      let assistantContent = "";
      let toolCallsDelta: Record<number, any> = {};
      let inXmlToolCall = false;
      let xmlBuffer = "";
      let turnUsage: any = null;

      const reader = streamRes.body!.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          const data = trimmed.slice(6);
          if (data === "[DONE]") continue;

          let parsed: any;
          try { parsed = JSON.parse(data); } catch { continue; }
          if (parsed.usage) {
            turnUsage = parsed.usage;
          }

          const delta = parsed.choices?.[0]?.delta;
          if (!delta) continue;

          if (delta.reasoning_content || delta.reasoning) {
            console.error(`[DEBUG] REASONING FOUND:`, JSON.stringify({ reasoning_content: String(delta.reasoning_content||"").slice(0,200), reasoning: String(delta.reasoning||"").slice(0,200) }));
          }

          if (delta.content) {
            const filtered = filterXmlToolCalls(delta.content, inXmlToolCall, xmlBuffer);
            inXmlToolCall = filtered.inXmlToolCall;
            xmlBuffer = filtered.xmlBuffer;
            if (filtered.content) {
              assistantContent += filtered.content;
              res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: filtered.content } }] })}\n\n`);
            }
          }

          const reason = delta.reasoning_content || delta.reasoning;
          if (reason) {
            res.write(`data: ${JSON.stringify({ type: "reasoning", data: reason })}\n\n`);
          }

          if (delta.tool_calls) {
            for (const tc of delta.tool_calls) {
              const idx = tc.index;
              if (!toolCallsDelta[idx]) toolCallsDelta[idx] = { id: "", name: "", args: "" };
              if (tc.id) toolCallsDelta[idx].id = tc.id;
              if (tc.function?.name) toolCallsDelta[idx].name = tc.function.name;
              if (tc.function?.arguments) toolCallsDelta[idx].args += tc.function.arguments;
            }
          }
        }
      }

      // accumulate usage from this turn
      if (turnUsage) {
        totalInputTokens += turnUsage.prompt_tokens || 0;
        totalOutputTokens += turnUsage.completion_tokens || 0;
      }

      // flush any remaining xml buffer content
      if (xmlBuffer && !xmlBuffer.includes("<invoke")) {
        assistantContent += xmlBuffer;
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: xmlBuffer } }] })}\n\n`);
      }

      const toolCallsArr = Object.values(toolCallsDelta)
        .filter((tc: any) => tc.id)
        .map((tc: any) => ({
          _id: tc.id,
          name: tc.name,
          args: tc.args ? JSON.parse(tc.args) : {},
        }));

      const msg: any = { role: "assistant", content: assistantContent };
      if (toolCallsArr.length > 0) {
        msg.tool_calls = toolCallsArr.map((tc: any) => ({
          id: tc._id,
          type: "function",
          function: { name: tc.name, arguments: JSON.stringify(tc.args) },
        }));
      }
      messages.push(msg);
      allMessages.push(toMemoryMsg(msg));

      const xmlToolCalls = parseMinimaxToolCalls(assistantContent);
      const allToolCalls = toolCallsArr.length > 0
        ? toolCallsArr
        : xmlToolCalls.map((c, i) => ({ name: c.name, args: c.args, _id: `call_${i}` }));

      if (allToolCalls.length === 0) break;

      turnCount++;
      console.error(`\n── Turn ${turnCount}: ${allToolCalls.length} tool call(s) ──`);

      res.write(`data: ${JSON.stringify({ type: "status", message: `Ejecutando ${allToolCalls.length} herramienta(s)...` })}\n\n`);

      const rawResults = await Promise.allSettled(
        allToolCalls.map(async (tc: any) => {
          console.error(`  ⏳ ${tc.name}(${JSON.stringify(tc.args)})`);
          const result = await executeMCPTool(tc.name, tc.args, { portfolioId, authToken });
          return { tc, result };
        }),
      );

      for (const settled of rawResults) {
        if (settled.status === "fulfilled") {
          const { tc, result } = settled.value;
          const resultStr = typeof result === "string" ? result : JSON.stringify(result);
          messages.push({ role: "tool", tool_call_id: tc._id, content: resultStr });
          allMessages.push(toMemoryMsg({ role: "tool", tool_call_id: tc._id, content: resultStr }));
          console.error(`  ✅ ${tc.name} done (${resultStr.length} chars)`);
        } else {
          const tc = allToolCalls[rawResults.indexOf(settled)];
          const errMsg = `Error: ${settled.reason?.message || settled.reason}`;
          messages.push({ role: "tool", tool_call_id: tc._id, content: errMsg });
          allMessages.push(toMemoryMsg({ role: "tool", tool_call_id: tc._id, content: errMsg }));
          console.error(`  ❌ ${tc.name}: ${settled.reason?.message}`);
        }
      }
    }

    if (turnCount >= MAX_TURNS) {
      res.write(`data: ${JSON.stringify({ type: "status", message: "Máximo de turns alcanzado" })}\n\n`);
    }

    console.error(`[AgentChat] Saving memory (${Math.min(allMessages.length, historyMessages)} entries)`);
    await saveMemory(portfolioId, allMessages, historyMessages);
    console.error(`[AgentChat] Done`);
    const cost = await calculateTokenCost(pm.model, totalInputTokens, totalOutputTokens);
    res.write(`data: ${JSON.stringify({ type: "cost", data: cost })}\n\n`);
    res.write("data: [DONE]\n\n");
    res.end();
  } catch (error: any) {
    console.error(`[AgentChat] Stream error:`, error);
    try { res.write(`data: ${JSON.stringify({ error: error.message })}\n\n`); } catch {}
    try { res.end(); } catch {}
  }
}

function filterXmlToolCalls(
  input: string,
  inTag: boolean,
  buffer: string,
): { content: string; inXmlToolCall: boolean; xmlBuffer: string } {
  let result = "";
  let currentInTag = inTag;
  let currentBuffer = buffer;

  if (currentInTag) {
    currentBuffer += input;
    const endIdx = currentBuffer.indexOf("</minimax:tool_call>");
    if (endIdx !== -1) {
      currentInTag = false;
      currentBuffer = currentBuffer.slice(endIdx + 20);
      const clean = currentBuffer.replace(/<[^>]*>/g, "");
      if (clean.trim()) {
        result += clean;
      }
      currentBuffer = "";
    }
    return { content: result, inXmlToolCall: currentInTag, xmlBuffer: currentBuffer };
  }

  const startIdx = input.indexOf("<minimax:tool_call");
  if (startIdx === -1) {
    return { content: input, inXmlToolCall: false, xmlBuffer: "" };
  }

  result += input.slice(0, startIdx);
  const afterStart = input.slice(startIdx);
  const endIdx = afterStart.indexOf("</minimax:tool_call>");
  if (endIdx !== -1) {
    const afterEnd = afterStart.slice(endIdx + 20);
    const clean = afterEnd.replace(/<[^>]*>/g, "");
    if (clean.trim()) {
      result += afterEnd.replace(/<[^>]*>/g, "");
    }
    return { content: result, inXmlToolCall: false, xmlBuffer: "" };
  }

  currentInTag = true;
  currentBuffer = afterStart;
  return { content: result, inXmlToolCall: true, xmlBuffer: currentBuffer };
}

// ── POST /v1/agent/chat/playground ──

async function playgroundResolveBaseUrl(provider?: string): Promise<string> {
  if (provider) {
    const providerId = provider.replace(/^aimodels-/, "");
    try {
      const db = await getModelsDb();
      const entry = db[providerId];
      if (entry?.api) return entry.api.replace(/\/+$/, "");
    } catch {}
  }
  return "https://openrouter.ai/api/v1";
}

function playgroundGenId(): string {
  return randomUUID();
}

export async function handleChatPlayground(req: Request, res: Response): Promise<void> {
  const authToken = req.headers.authorization?.slice(7);
  if (!authToken) {
    res.status(401).json({ error: "Unauthorized", message: "Missing auth token" });
    return;
  }

  const body = req.body || {};
  const { prompt: userMessage, systemPrompt, integrationId, portfolioId, playgroundId, model, temperature, history: inputHistory, stream: streamMode, maxTokens, reasoningEffort } = body;
  const mode = (req.query.mode as string)?.trim() as "plan" | "trading" | "autonomous-execution" | undefined;

  if (!userMessage?.trim()) {
    res.status(400).json({ error: "Bad Request", message: "prompt is required in body" });
    return;
  }
  if (!systemPrompt?.trim()) {
    res.status(400).json({ error: "Bad Request", message: "systemPrompt is required in body" });
    return;
  }
  if (!integrationId?.trim()) {
    res.status(400).json({ error: "Bad Request", message: "integrationId is required in body" });
    return;
  }

  try {
    let apiKey: string;
    let baseApiUrl: string;
    let finalModel: string;
    let finalTemp: number;
    let finalMaxTokens: number;

    if (playgroundId?.trim()) {
      const pm = await getPlaygroundProviderModel(playgroundId.trim(), authToken);
      if (model) pm.model = model;
      if (pm.model.endsWith(":free")) pm.model = pm.model.slice(0, -5);
      finalModel = pm.model;
      finalTemp = temperature != null ? parseFloat(temperature) : pm.temperature;
      finalMaxTokens = maxTokens || pm.maxTokens;
      apiKey = pm.apiKey;
      baseApiUrl = pm.baseUrl;
      console.error(`[Playground] Using getPlaygroundProviderModel: model=${finalModel} baseUrl=${baseApiUrl} temp=${finalTemp}`);
    } else if (portfolioId?.trim()) {
      const pm = await getProviderModel(portfolioId.trim(), authToken);
      if (model) pm.model = model;
      if (pm.model.endsWith(":free")) pm.model = pm.model.slice(0, -5);
      finalModel = pm.model;
      finalTemp = temperature != null ? parseFloat(temperature) : pm.temperature;
      finalMaxTokens = maxTokens || pm.maxTokens;
      apiKey = pm.apiKey;
      baseApiUrl = pm.baseUrl;
      console.error(`[Playground] Using getProviderModel: model=${finalModel} baseUrl=${baseApiUrl} temp=${finalTemp}`);
    } else {
      const intUrl = `${config.integrationApi.url}/api/integrations/${integrationId}`;
      console.error(`[Playground] Fetching integration: ${intUrl}`);
      const intRes = await fetch(intUrl, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!intRes.ok) {
        const errBody = await intRes.text();
        throw new Error(`Integration API error: ${intRes.status} - ${errBody}`);
      }
      const intJson: any = await intRes.json();
      const intData = intJson.data || intJson;

      apiKey = intData.config?.SECRET_API_KEY || intData.config?.SECRET_KEY || "";
      const providerId: string = intData.config?.PROVIDER_ID || intData.provider?.replace(/^aimodels-/, "") || "openrouter";

      finalModel = model || "minimax/minimax-m2.5";
      if (finalModel.endsWith(":free")) finalModel = finalModel.slice(0, -5);
      finalTemp = temperature != null ? parseFloat(temperature) : 0.7;
      finalMaxTokens = maxTokens || 8192;
      baseApiUrl = await playgroundResolveBaseUrl(providerId);
      if (intData.config?.URL) {
        baseApiUrl = intData.config.URL.replace(/\/+$/, "");
      }
    }

    let hasMCP = false;
    let mcpTools: any[] = [];
    let executeMCPTool: any;
    const callLLM = buildCallLLM({ baseUrl: baseApiUrl, model: finalModel, apiKey, temperature: finalTemp, maxTokens: finalMaxTokens, reasoningEffort });

    if (portfolioId?.trim()) {
      try {
        const tools = await import("../mcp-tools/tools/index.js");
        mcpTools = tools.getToolsAsOpenAIFormat();
        executeMCPTool = tools.executeMCPTool;
        hasMCP = mcpTools.length > 0;
        const toolNames = mcpTools.map((t: any) => t.function?.name || t.name).join(", ");
        console.error(`[Playground] portfolioId=${portfolioId} loaded ${mcpTools.length} MCP tools: [${toolNames}]`);
        console.error(`[Playground] First tool sample:`, JSON.stringify(mcpTools[0]?.function?.name || mcpTools[0]?.name));
      } catch (e: any) {
        console.error(`[Playground] Failed to load MCP tools: ${e.message}`);
      }
    }

    const llmMessages: any[] = [
      { role: "system", content: systemPrompt + "\n\n" + buildForceSystemPrompt({ portfolioId: portfolioId?.trim(), tradeDate: extractOrGenerateTradeDate(userMessage), tools: mcpTools, mode }) },
      ...(Array.isArray(inputHistory) ? inputHistory.map((m: any) => ({ role: m.role, content: m.content })) : []),
      { role: "user", content: userMessage },
    ];

    const payload: any = {
      model: finalModel,
      messages: llmMessages,
      temperature: finalTemp,
      max_tokens: finalMaxTokens,
      stream: streamMode === true || streamMode === "true",
    };
    if (reasoningEffort) {
      payload.reasoning_effort = reasoningEffort;
    }

    const llmUrl = `${baseApiUrl}/chat/completions`;
    console.error(`[Playground] POST ${llmUrl} model=${finalModel} messages=${llmMessages.length} stream=${payload.stream}`);

    const llmHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` };

    if (payload.stream) {
      if (hasMCP) {
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");

        const messages: any[] = [
          { role: "system", content: systemPrompt + "\n\n" + buildForceSystemPrompt({ portfolioId: portfolioId?.trim(), tradeDate: extractOrGenerateTradeDate(userMessage), tools: mcpTools, mode }) },
          ...(Array.isArray(inputHistory) ? inputHistory.map((m: any) => ({ role: m.role, content: m.content })) : []),
          { role: "user", content: userMessage },
        ];
        const allMessages: any[] = [...(Array.isArray(inputHistory) ? inputHistory : [])];
        allMessages.push({ role: "user", content: userMessage, _id: playgroundGenId(), timestamp: new Date().toISOString() });

        const toolResults: Array<{ name: string; args: any; result: any }> = [];
        let turnCount = 0;
        const MAX_TURNS = 5;
        let finalResponse = "";
        let totalInputTokens = 0;
        let totalOutputTokens = 0;

        try {
          while (turnCount < MAX_TURNS) {
            const streamRes = await callLLM(messages, mcpTools, true);
            let assistantContent = "";
            let toolCallsDelta: Record<number, any> = {};
            let inXmlToolCall = false;
            let xmlBuffer = "";
            let turnUsage: any = null;

            const reader = streamRes.body!.getReader();
            const decoder = new TextDecoder();

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              const chunk = decoder.decode(value, { stream: true });
              const lines = chunk.split("\n");
              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed.startsWith("data: ")) continue;
                const data = trimmed.slice(6);
                if (data === "[DONE]") continue;
                let parsed: any;
                try { parsed = JSON.parse(data); } catch { continue; }
                if (parsed.usage) {
                  turnUsage = parsed.usage;
                }
                const delta = parsed.choices?.[0]?.delta;
                if (!delta) continue;

                if (delta.content) {
                  const filtered = filterXmlToolCalls(delta.content, inXmlToolCall, xmlBuffer);
                  inXmlToolCall = filtered.inXmlToolCall;
                  xmlBuffer = filtered.xmlBuffer;
                  if (filtered.content) {
                    assistantContent += filtered.content;
                    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: filtered.content } }] })}\n\n`);
                  }
                }

                const reason = delta.reasoning_content || delta.reasoning;
                if (reason) {
                  res.write(`data: ${JSON.stringify({ type: "reasoning", data: reason })}\n\n`);
                }

                if (delta.tool_calls) {
                  for (const tc of delta.tool_calls) {
                    const idx = tc.index;
                    if (!toolCallsDelta[idx]) toolCallsDelta[idx] = { id: "", name: "", args: "" };
                    if (tc.id) toolCallsDelta[idx].id = tc.id;
                    if (tc.function?.name) toolCallsDelta[idx].name = tc.function.name;
                    if (tc.function?.arguments) toolCallsDelta[idx].args += tc.function.arguments;
                  }
                }
              }
            }

            if (xmlBuffer && !xmlBuffer.includes("<invoke")) {
              assistantContent += xmlBuffer;
              res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: xmlBuffer } }] })}\n\n`);
            }

            const toolCallsArr = Object.values(toolCallsDelta)
              .filter((tc: any) => tc.id)
              .map((tc: any) => ({
                _id: tc.id,
                name: tc.name,
                args: tc.args ? JSON.parse(tc.args) : {},
              }));

            const msg: any = { role: "assistant", content: assistantContent };
            if (toolCallsArr.length > 0) {
              msg.tool_calls = toolCallsArr.map((tc: any) => ({
                id: tc._id,
                type: "function",
                function: { name: tc.name, arguments: JSON.stringify(tc.args) },
              }));
            }
            messages.push(msg);
            allMessages.push({ role: "assistant", content: assistantContent, _id: playgroundGenId(), timestamp: new Date().toISOString() });

            const xmlToolCalls = parseMinimaxToolCalls(assistantContent);
            const allToolCalls = toolCallsArr.length > 0
              ? toolCallsArr
              : xmlToolCalls.map((c, i) => ({ name: c.name, args: c.args, _id: `call_${i}` }));

            if (turnUsage) {
              totalInputTokens += turnUsage.prompt_tokens || 0;
              totalOutputTokens += turnUsage.completion_tokens || 0;
            }

            if (allToolCalls.length === 0) {
              finalResponse = assistantContent;
              break;
            }

            turnCount++;
            console.error(`[Playground] Stream turn ${turnCount}: ${allToolCalls.length} tool call(s)`);
            res.write(`data: ${JSON.stringify({ type: "status", message: `Ejecutando ${allToolCalls.length} herramienta(s)...` })}\n\n`);

            const rawResults = await Promise.allSettled(
              allToolCalls.map(async (tc: any) => {
                console.error(`  ⏳ ${tc.name}(${JSON.stringify(tc.args)})`);
                const result = await executeMCPTool(tc.name, tc.args, { portfolioId: portfolioId!.trim(), authToken });
                toolResults.push({ name: tc.name, args: tc.args, result });
                return { tc, result };
              }),
            );

            for (const settled of rawResults) {
              if (settled.status === "fulfilled") {
                const { tc, result } = settled.value;
                const resultStr = typeof result === "string" ? result : JSON.stringify(result);
                messages.push({ role: "tool", tool_call_id: tc._id, content: resultStr });
                allMessages.push({ role: "tool", tool_call_id: tc._id, content: resultStr, _id: playgroundGenId(), timestamp: new Date().toISOString() });
                console.error(`  ✅ ${tc.name} done`);
              } else {
                const tc = allToolCalls[rawResults.indexOf(settled)];
                const errMsg = `Error: ${settled.reason?.message || settled.reason}`;
                messages.push({ role: "tool", tool_call_id: tc._id, content: errMsg });
                allMessages.push({ role: "tool", tool_call_id: tc._id, content: errMsg, _id: playgroundGenId(), timestamp: new Date().toISOString() });
                toolResults.push({ name: tc.name, args: tc.args, result: { error: errMsg } });
                console.error(`  ❌ ${tc.name}: ${settled.reason?.message}`);
              }
            }
          }

          if (turnCount >= MAX_TURNS) {
            finalResponse = messages[messages.length - 1]?.content || "(max turns reached)";
          }

          const cost = await calculateTokenCost(finalModel, totalInputTokens, totalOutputTokens);
          res.write(`data: ${JSON.stringify({ type: "complete", data: { response: finalResponse, history: allMessages, model: finalModel, cost, toolResults, turns: turnCount } })}\n\n`);
        } catch (error: any) {
          console.error(`[Playground] Stream error:`, error);
          try { res.write(`data: ${JSON.stringify({ error: error.message })}\n\n`); } catch {}
        }
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }

      const streamRes = await fetch(llmUrl, { method: "POST", headers: llmHeaders, body: JSON.stringify(payload) });
      if (!streamRes.ok) {
        const errText = await streamRes.text();
        throw new Error(`LLM API error: ${streamRes.status} - ${errText}`);
      }

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");

      let fullContent = "";
      let streamUsage: any = null;
      const reader = streamRes.body!.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          const data = trimmed.slice(6);
          if (data === "[DONE]") continue;
          let parsed: any;
          try { parsed = JSON.parse(data); } catch { continue; }
          if (parsed.usage) {
            streamUsage = parsed.usage;
          }
          const delta = parsed.choices?.[0]?.delta;
          if (delta?.content) {
            fullContent += delta.content;
            res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: delta.content } }] })}\n\n`);
          }
          const reason = delta?.reasoning_content || delta?.reasoning;
          if (reason) {
            res.write(`data: ${JSON.stringify({ type: "reasoning", data: reason })}\n\n`);
          }
        }
      }

      const cost = await calculateTokenCost(
        finalModel,
        streamUsage?.prompt_tokens || 0,
        streamUsage?.completion_tokens || 0,
      );

      const userMsg = { role: "user", content: userMessage, _id: playgroundGenId(), timestamp: new Date().toISOString() };
      const asstMsg = { role: "assistant", content: fullContent, _id: playgroundGenId(), timestamp: new Date().toISOString() };
      const history = [...(Array.isArray(inputHistory) ? inputHistory : []), userMsg, asstMsg];

      res.write(`data: ${JSON.stringify({ type: "complete", data: { response: fullContent, history, model: finalModel, cost } })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }

    if (hasMCP) {
      let finalResponse = "";
      let totalInputTokens = 0;
      let totalOutputTokens = 0;

      // ── Server-side autonomous cycle interception ──
      const cycleKeywords = ["ejecuta ciclo", "ejecute el ciclo", "ciclo autónomo", "ciclo de gestión", "run cycle", "executeDecisionCycle", "gestiona mi portafolio", "gestiona mi cartera", "autonomía completa"];
      const isCycleRequest = cycleKeywords.some(kw => userMessage.toLowerCase().includes(kw));

      if (isCycleRequest) {
        console.error(`[Playground] Detected autonomous cycle request. Executing executeDecisionCycle server-side...`);
        try {
          const rawResult = await executeMCPTool("executeDecisionCycle", {
            portfolioId: portfolioId!.trim(),
            maxSignals: 5,
          }, { portfolioId: portfolioId!.trim(), authToken });

          const resultStr = typeof rawResult === "string" ? rawResult : JSON.stringify(rawResult);
          let parsed: any;
          try { parsed = JSON.parse(resultStr); } catch { parsed = { raw: resultStr }; }

          const lines: string[] = [];
          lines.push("## Resumen del Ciclo de Gestión Autónoma");
          lines.push("");
          lines.push(`**Capital Disponible:** $${parsed.availableCapital?.toFixed(2) || "N/A"}`);
          lines.push(`**Capital Total:** $${parsed.totalCapital?.toFixed(2) || "N/A"}`);
          lines.push(`**Posiciones Abiertas:** ${parsed.openPositionsCount ?? "N/A"}`);
          lines.push("");

          if (parsed.rebalanceActions?.length > 0) {
            lines.push("### Rebalanceos Ejecutados");
            for (const r of parsed.rebalanceActions) {
              lines.push(`- **${r.symbol}**: ${r.action} — ${r.reason}`);
            }
            lines.push("");
          }

          if (parsed.evaluatedSignals?.length > 0) {
            const shown = parsed.evaluatedSignals.filter((s: any) => s.symbol || s.compositeScore);
            lines.push("### Señales Evaluadas");
            for (const s of shown) {
              lines.push(`- **${s.symbol || "(sin símbolo)"}** — Score: ${s.compositeScore?.toFixed(2) || "N/A"}, Confianza: ${((s.confidence || 0) * 100).toFixed(0)}%, Sugerencia: ${s.suggestion}`);
            }
            lines.push("");
          } else {
            lines.push("**No hay señales disponibles en el pool en este momento.**");
            lines.push("");
          }

          if (parsed.openedOrders?.length > 0) {
            lines.push("### Órdenes Abiertas");
            for (const o of parsed.openedOrders) {
              lines.push(`- **${o.symbol}**: $${o.capital?.toFixed(2) || "N/A"} asignados — ${o.status}`);
            }
            lines.push("");
          } else {
            lines.push("**No se abrieron nuevas posiciones.**");
            lines.push("");
          }

          if (parsed.monitoredPositions?.length > 0) {
            lines.push("### Posiciones Monitoreadas");
            for (const m of parsed.monitoredPositions) {
              lines.push(`- **${m.symbol}**: ${m.status}`);
            }
            lines.push("");
          }

          if (parsed.errors?.length > 0) {
            lines.push("### Errores");
            for (const e of parsed.errors) {
              lines.push(`- ${e.symbol ? `**${e.symbol}**: ` : ""}${e.error || e.message}`);
            }
            lines.push("");
          }

          lines.push(`**ID del Reporte:** ${parsed.actionReportId || "N/A"}`);
          finalResponse = lines.join("\n");

          if (streamMode === true || streamMode === "true") {
            res.setHeader("Content-Type", "text/event-stream");
            res.setHeader("Cache-Control", "no-cache");
            res.setHeader("Connection", "keep-alive");
            res.setHeader("X-Accel-Buffering", "no");
            res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: finalResponse } }] })}\n\n`);
            const cost = await calculateTokenCost(finalModel, 0, 0);
            res.write(`data: ${JSON.stringify({ type: "complete", data: { response: finalResponse, history: [], model: finalModel, cost, toolResults: [{ name: "executeDecisionCycle", args: { portfolioId: portfolioId!.trim(), maxSignals: 5 }, result: resultStr }], turns: 1 } })}\n\n`);
            res.write("data: [DONE]\n\n");
            res.end();
            return;
          }

          res.json({
            success: true,
            data: {
              response: finalResponse,
              history: [],
              model: finalModel,
              cost: await calculateTokenCost(finalModel, 0, 0),
              toolResults: [{ name: "executeDecisionCycle", args: { portfolioId: portfolioId!.trim(), maxSignals: 5 }, result: resultStr }],
              turns: 1,
            },
          });
          return;
        } catch (cycleErr: any) {
          console.error(`[Playground] executeDecisionCycle failed: ${cycleErr.message}`);
          const errorResp = `## Error en Ciclo Autónomo\n\nNo se pudo ejecutar el ciclo: ${cycleErr.message}`;
          res.json({ success: true, data: { response: errorResp, history: [], model: finalModel, cost: await calculateTokenCost(finalModel, 0, 0), toolResults: [{ name: "executeDecisionCycle", args: { portfolioId: portfolioId!.trim() }, result: { error: cycleErr.message } }], turns: 0 } });
          return;
        }
      }

      // ── Normal LLM-driven MCP flow ──
      const MAX_TURNS = 5;
      const messages: any[] = [
        { role: "system", content: systemPrompt + "\n\n" + buildForceSystemPrompt({ portfolioId: portfolioId?.trim(), tradeDate: extractOrGenerateTradeDate(userMessage), tools: mcpTools }) },
        ...(Array.isArray(inputHistory) ? inputHistory.map((m: any) => ({ role: m.role, content: m.content })) : []),
        { role: "user", content: userMessage },
      ];
      let allMessages: any[] = [
        ...(Array.isArray(inputHistory) ? inputHistory : []),
      ];
      const userMsg = { role: "user", content: userMessage, _id: playgroundGenId(), timestamp: new Date().toISOString() };
      allMessages.push(userMsg);

      let turnCount = 0;
      const toolResults: Array<{ name: string; args: any; result: any }> = [];

      while (turnCount < MAX_TURNS) {
        const data = await callLLM(messages, mcpTools, false);
        const choice = data.choices?.[0];
        if (!choice) break;

        if (data.usage) {
          totalInputTokens += data.usage.prompt_tokens || 0;
          totalOutputTokens += data.usage.completion_tokens || 0;
        }

        const msg = choice.message;
        messages.push(msg);
        const asstMsg = { role: "assistant", content: msg.content || "", _id: playgroundGenId(), timestamp: new Date().toISOString() };
        allMessages.push(asstMsg);

        const toolCalls = parseContentToolCalls(msg);
        if (!toolCalls || toolCalls.length === 0) {
          finalResponse = msg.content || "";
          break;
        }

        turnCount++;
        console.error(`[Playground] Turn ${turnCount}: ${toolCalls.length} tool call(s)`);

        const rawResults = await Promise.allSettled(
          toolCalls.map(async (tc: any) => {
            console.error(`  ⏳ ${tc.name}(${JSON.stringify(tc.args)})`);
            const result = await executeMCPTool(tc.name, tc.args, { portfolioId: portfolioId!.trim(), authToken });
            toolResults.push({ name: tc.name, args: tc.args, result });
            return { tc, result };
          }),
        );

        for (const settled of rawResults) {
          if (settled.status === "fulfilled") {
            const { tc, result } = settled.value;
            const resultStr = typeof result === "string" ? result : JSON.stringify(result);
            messages.push({ role: "tool", tool_call_id: tc._id, content: resultStr });
            allMessages.push({ role: "tool", tool_call_id: tc._id, content: resultStr, _id: playgroundGenId(), timestamp: new Date().toISOString() });
            console.error(`  ✅ ${tc.name} done`);
          } else {
            const tc = toolCalls[rawResults.indexOf(settled)];
            const errMsg = `Error: ${settled.reason?.message || settled.reason}`;
            messages.push({ role: "tool", tool_call_id: tc._id, content: errMsg });
            allMessages.push({ role: "tool", tool_call_id: tc._id, content: errMsg, _id: playgroundGenId(), timestamp: new Date().toISOString() });
            toolResults.push({ name: tc.name, args: tc.args, result: { error: errMsg } });
            console.error(`  ❌ ${tc.name}: ${settled.reason?.message}`);
          }
        }
      }

      if (turnCount >= MAX_TURNS) {
        finalResponse = messages[messages.length - 1]?.content || "(max turns reached)";
      }

      const cost = await calculateTokenCost(finalModel, totalInputTokens, totalOutputTokens);

      res.json({
        success: true,
        data: {
          response: finalResponse,
          history: allMessages,
          model: finalModel,
          cost,
          toolResults,
          turns: turnCount,
        },
      });
      return;
    }

    const llmRes = await fetch(llmUrl, { method: "POST", headers: llmHeaders, body: JSON.stringify(payload) });
    if (!llmRes.ok) {
      const errText = await llmRes.text();
      throw new Error(`LLM API error: ${llmRes.status} - ${errText}`);
    }

    const llmData: any = await llmRes.json();
    const responseContent = llmData.choices?.[0]?.message?.content || "";
    const usage = llmData.usage;

    const cost = await calculateTokenCost(
      finalModel,
      usage?.prompt_tokens || 0,
      usage?.completion_tokens || 0,
    );

    const userMsg = { role: "user", content: userMessage, _id: playgroundGenId(), timestamp: new Date().toISOString() };
    const asstMsg = { role: "assistant", content: responseContent, _id: playgroundGenId(), timestamp: new Date().toISOString() };
    const history = [...(Array.isArray(inputHistory) ? inputHistory : []), userMsg, asstMsg];

    res.json({ success: true, data: { response: responseContent, history, model: finalModel, cost } });

  } catch (error: any) {
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal Error", message: error.message });
    } else {
      try { res.write(`data: {"error":"${error.message}"}\n\n`); res.end(); } catch {}
    }
  }
}
