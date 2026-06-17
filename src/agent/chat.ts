import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { getPlaygroundProviderModel } from "./utils/getProviderModel.js";
import { calculateTokenCost } from "./costCalculatorAi.js";
import { getModelsDb } from "./utils/modelsDb.js";
import { buildForceSystemPrompt, extractOrGenerateDate } from "../forceSystemPrompt.js";
import { loadMemoryById, saveMemoryById } from "../memory/agentMemory.js";
import { getIntegration } from "../services/integration.service.js";
import { langfuse } from "../services/langfuse.js";

function mapHistory(m: any): any {
  return {
    role: m.role,
    content: m.content,
    ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}),
    ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}),
  };
}

function filterHistory(m: any): boolean {
  return m.role !== "tool";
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
      console.error(`[LLM] Sending ${tools.length} tool(s) with tool_choice=auto`);
    } else {
      console.error(`[LLM] No tools provided to LLM call`);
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
  const authToken = "";

  const body = req.body || {};
  const { prompt: userMessage, systemPrompt, integrationId, playgroundId, model, temperature, stream: streamMode, maxTokens, reasoningEffort, memoryId, ownerId, mark, promptId } = body;
  const mode = (req.query.mode as string)?.trim();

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

  const inputHistory: any[] = [];
  if (memoryId) {
    try {
      const mem = await loadMemoryById(memoryId);
      inputHistory.push(...mem.map(mapHistory));
    } catch {}
  }

  let lfTrace: any;
  try {
    lfTrace = langfuse.trace({
      id: randomUUID(),
      name: "playground-chat",
      input: { prompt: userMessage, systemPrompt, integrationId },
      metadata: { playgroundId, memoryId, ownerId },
      sessionId: playgroundId || integrationId,
    });
    let apiKey: string;
    let baseApiUrl: string;
    let finalModel: string;
    let finalTemp: number;
    let finalMaxTokens: number;
    let playgroundTools: string[] = [];

    if (playgroundId?.trim()) {
      const pm = await getPlaygroundProviderModel(playgroundId.trim(), authToken);
      if (model) pm.model = model;
      if (pm.model.endsWith(":free")) pm.model = pm.model.slice(0, -5);
      finalModel = pm.model;
      finalTemp = temperature != null ? parseFloat(temperature) : pm.temperature;
      finalMaxTokens = maxTokens || pm.maxTokens;
      apiKey = pm.apiKey;
      baseApiUrl = pm.baseUrl;
      playgroundTools = pm.tools || [];
      console.error(`[Playground] Using getPlaygroundProviderModel: model=${finalModel} baseUrl=${baseApiUrl} temp=${finalTemp}`);
    } else {
      const intData: any = await getIntegration(integrationId, null);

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

    try {
      const tools = await import("../mcp-tools/tools/index.js");
      mcpTools = tools.getToolsAsOpenAIFormat();
      executeMCPTool = tools.executeMCPTool;
      hasMCP = mcpTools.length > 0;
      const toolNames = mcpTools.map((t: any) => t.function?.name || t.name).join(", ");
      console.error(`[Playground] Loaded ${mcpTools.length} MCP tools: [${toolNames}]`);
    } catch (e: any) {
      console.error(`[Playground] Failed to load MCP tools: ${e.message}`);
    }

    const allowTools = playgroundTools.length > 0
      ? playgroundTools
      : (body._agentPublishTools as string[] | undefined) || [];
    if (allowTools.length > 0) {
      const allowed = new Set(allowTools);
      mcpTools = mcpTools.filter(t => allowed.has(t.function?.name || t.name));
      hasMCP = mcpTools.length > 0;
      console.error(`[Playground] Filtered to ${mcpTools.length} tools by selection: [${mcpTools.map((t: any) => t.function?.name || t.name).join(", ")}]`);
    }

    const llmMessages: any[] = [
      { role: "system", content: systemPrompt + "\n\n" + buildForceSystemPrompt({ tradeDate: extractOrGenerateDate(userMessage), tools: mcpTools }) },
    ...(Array.isArray(inputHistory) ? inputHistory.filter(filterHistory).map(mapHistory) : []),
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
          { role: "system", content: systemPrompt + "\n\n" + buildForceSystemPrompt({ tradeDate: extractOrGenerateDate(userMessage), tools: mcpTools }) },
          ...(Array.isArray(inputHistory) ? inputHistory.filter(filterHistory).map(mapHistory) : []),
          { role: "user", content: userMessage },
        ];
        const allMessages: any[] = [...(Array.isArray(inputHistory) ? inputHistory : [])];
        allMessages.push({ role: "user", content: userMessage, _id: playgroundGenId(), timestamp: new Date().toISOString() });

        const toolResults: Array<{ name: string; args: any; result: any }> = [];
        let turnCount = 0;
        const MAX_TURNS = 15;
        let finalResponse = "";
        let totalInputTokens = 0;
        let totalOutputTokens = 0;

        try {
          let lastWrite = Date.now();
          const heartbeatTimer = setInterval(() => {
            if (Date.now() - lastWrite >= 15000) {
              try { res.write(": heartbeat\n\n"); } catch {}
              lastWrite = Date.now();
            }
          }, 15000);
          const heartbeatWrap = (cb: () => void) => { cb(); lastWrite = Date.now(); };

          while (turnCount < MAX_TURNS) {
            const lfGen = lfTrace.generation({
              name: `llm-turn-${turnCount}`,
              model: finalModel,
              input: { messages: messages.map((m: any) => ({ role: m.role, content: m.content })) },
              startTime: new Date().toISOString(),
            });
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
                    heartbeatWrap(() => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: filtered.content } }] })}\n\n`));
                  }
                }

                const reason = delta.reasoning_content || delta.reasoning;
                if (reason) {
                  heartbeatWrap(() => res.write(`data: ${JSON.stringify({ type: "reasoning", data: reason })}\n\n`));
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
              heartbeatWrap(() => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: xmlBuffer } }] })}\n\n`));
            }

            lfGen.end({
              output: assistantContent,
              usage: {
                promptTokens: turnUsage?.prompt_tokens,
                completionTokens: turnUsage?.completion_tokens,
                totalTokens: turnUsage?.total_tokens,
              },
            });

            const toolCallsArr = Object.values(toolCallsDelta)
              .filter((tc: any) => tc.id)
              .map((tc: any) => ({
                _id: tc.id,
                name: tc.name,
                args: tc.args ? JSON.parse(tc.args) : {},
              }));
            if (toolCallsArr.length > 0) {
              console.error(`[Playground] ✅ Model called tool(s): ${toolCallsArr.map((tc: any) => tc.name).join(", ")}`);
            } else {
              console.error(`[Playground] ⚠️ Model did NOT call any tool (streaming MCP path) — content="${assistantContent.slice(0, 100)}"`);
            }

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
              console.error(`[Playground] ⚠️ Model responded WITHOUT calling any tool (content length: ${assistantContent.length})`);
              finalResponse = assistantContent;
              break;
            }

            turnCount++;
            console.error(`[Playground] Stream turn ${turnCount}: ${allToolCalls.length} tool call(s)`);
            res.write(`data: ${JSON.stringify({ type: "status", message: `Ejecutando ${allToolCalls.length} herramienta(s)...` })}\n\n`);

            const rawResults = await Promise.allSettled(
              allToolCalls.map(async (tc: any) => {
                console.error(`  ⏳ ${tc.name}(${JSON.stringify(tc.args)})`);
                const lfToolSpan = lfTrace.span({
                  name: `tool:${tc.name}`,
                  input: tc.args,
                  startTime: new Date().toISOString(),
                });
                const result = await executeMCPTool(tc.name, tc.args, { authToken });
                lfToolSpan.end({ output: result });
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
        if (memoryId) {
          try {
            await saveMemoryById(memoryId, allMessages, 90, { ownerId, mark, promptId });
          } catch (e) { console.error("[AgentChat] Save memory error (path 1):", e); }
        }
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }

      const lfGen = lfTrace.generation({
        name: "llm-call",
        model: finalModel,
        input: payload,
        startTime: new Date().toISOString(),
      });
      const streamRes = await fetch(llmUrl, { method: "POST", headers: llmHeaders, body: JSON.stringify(payload) });
      if (!streamRes.ok) {
        const errText = await streamRes.text();
        lfGen.end({ output: errText, level: "ERROR", statusMessage: `HTTP ${streamRes.status}` });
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
      let lastWrite = Date.now();
      const heartbeatTimer = setInterval(() => {
        if (Date.now() - lastWrite >= 15000) {
          try { res.write(": heartbeat\n\n"); } catch {}
          lastWrite = Date.now();
        }
      }, 15000);
      const heartbeatWrap = (cb: () => void) => { cb(); lastWrite = Date.now(); };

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
            heartbeatWrap(() => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: delta.content } }] })}\n\n`));
          }
          const reason = delta?.reasoning_content || delta?.reasoning;
          if (reason) {
            heartbeatWrap(() => res.write(`data: ${JSON.stringify({ type: "reasoning", data: reason })}\n\n`));
          }
        }
      }
      clearInterval(heartbeatTimer);

      lfGen.end({
        output: fullContent,
        usage: {
          promptTokens: streamUsage?.prompt_tokens,
          completionTokens: streamUsage?.completion_tokens,
          totalTokens: streamUsage?.total_tokens,
        },
      });

      const cost = await calculateTokenCost(
        finalModel,
        streamUsage?.prompt_tokens || 0,
        streamUsage?.completion_tokens || 0,
      );

      const userMsg = { role: "user", content: userMessage, _id: playgroundGenId(), timestamp: new Date().toISOString() };
      const asstMsg = { role: "assistant", content: fullContent, _id: playgroundGenId(), timestamp: new Date().toISOString() };
      const history = [...(Array.isArray(inputHistory) ? inputHistory : []), userMsg, asstMsg];

      if (memoryId) {
        try {
          await saveMemoryById(memoryId, history, 90, { ownerId, mark, promptId });
        } catch (e) { console.error("[AgentChat] Save memory error (path 2):", e); }
      }

      res.write(`data: ${JSON.stringify({ type: "complete", data: { response: fullContent, history, model: finalModel, cost } })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }

    if (hasMCP) {
      let finalResponse = "";
      let totalInputTokens = 0;
      let totalOutputTokens = 0;

      // ── Normal LLM-driven MCP flow ──
      const MAX_TURNS = 10;
      const messages: any[] = [
        { role: "system", content: systemPrompt + "\n\n" + buildForceSystemPrompt({ tradeDate: extractOrGenerateDate(userMessage), tools: mcpTools }) },
        ...(Array.isArray(inputHistory) ? inputHistory.filter(filterHistory).map(mapHistory) : []),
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
        const lfGen = lfTrace.generation({
          name: `llm-turn-${turnCount}`,
          model: finalModel,
          input: { messages: messages.map((m: any) => ({ role: m.role, content: m.content })) },
          startTime: new Date().toISOString(),
        });
        const data = await callLLM(messages, mcpTools, false);
        const choice = data.choices?.[0];
        if (!choice) break;

        if (data.usage) {
          totalInputTokens += data.usage.prompt_tokens || 0;
          totalOutputTokens += data.usage.completion_tokens || 0;
        }

        const msg = choice.message;
        lfGen.end({
          output: msg.content || "",
          usage: {
            promptTokens: data.usage?.prompt_tokens,
            completionTokens: data.usage?.completion_tokens,
            totalTokens: data.usage?.total_tokens,
          },
        });
        const hasToolCalls = !!(msg.tool_calls?.length || (msg.content && msg.content.includes("<invoke")));
        console.error(`[Playground] LLM response: tool_calls=${hasToolCalls} content_length=${(msg.content || "").length} finish_reason=${choice.finish_reason}`);

        messages.push(msg);
        const asstMsg = { role: "assistant", content: msg.content || "", _id: playgroundGenId(), timestamp: new Date().toISOString() };
        allMessages.push(asstMsg);

        const toolCalls = parseContentToolCalls(msg);
        if (!toolCalls || toolCalls.length === 0) {
          console.error(`[Playground] ⚠️ Model responded WITHOUT calling any tool (non-streaming MCP path)`);
          finalResponse = msg.content || "";
          break;
        }

        turnCount++;
        console.error(`[Playground] Turn ${turnCount}: ${toolCalls.length} tool call(s)`);

        const rawResults = await Promise.allSettled(
          toolCalls.map(async (tc: any) => {
            console.error(`  ⏳ ${tc.name}(${JSON.stringify(tc.args)})`);
            const lfToolSpan = lfTrace.span({
              name: `tool:${tc.name}`,
              input: tc.args,
              startTime: new Date().toISOString(),
            });
            const result = await executeMCPTool(tc.name, tc.args, { authToken });
            lfToolSpan.end({ output: result });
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

      if (memoryId) {
        try {
          await saveMemoryById(memoryId, allMessages, 90, { ownerId, mark, promptId });
        } catch (e) { console.error("[AgentChat] Save memory error (path 3):", e); }
      }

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

    const lfGen = lfTrace.generation({
      name: "llm-call",
      model: finalModel,
      input: payload,
      startTime: new Date().toISOString(),
    });
    const llmRes = await fetch(llmUrl, { method: "POST", headers: llmHeaders, body: JSON.stringify(payload) });
    if (!llmRes.ok) {
      const errText = await llmRes.text();
      lfGen.end({ output: errText, level: "ERROR", statusMessage: `HTTP ${llmRes.status}` });
      throw new Error(`LLM API error: ${llmRes.status} - ${errText}`);
    }

    const llmData: any = await llmRes.json();
    const responseContent = llmData.choices?.[0]?.message?.content || "";
    const usage = llmData.usage;
    lfGen.end({
      output: responseContent,
      usage: {
        promptTokens: usage?.prompt_tokens,
        completionTokens: usage?.completion_tokens,
        totalTokens: usage?.total_tokens,
      },
    });

    const cost = await calculateTokenCost(
      finalModel,
      usage?.prompt_tokens || 0,
      usage?.completion_tokens || 0,
    );

    const userMsg = { role: "user", content: userMessage, _id: playgroundGenId(), timestamp: new Date().toISOString() };
    const asstMsg = { role: "assistant", content: responseContent, _id: playgroundGenId(), timestamp: new Date().toISOString() };
    const history = [...(Array.isArray(inputHistory) ? inputHistory : []), userMsg, asstMsg];

    if (memoryId) {
      try {
        await saveMemoryById(memoryId, history, 90, { ownerId, mark, promptId });
      } catch (e) { console.error("[AgentChat] Save memory error (path 4):", e); }
    }

    res.json({ success: true, data: { response: responseContent, history, model: finalModel, cost } });

  } catch (error: any) {
    if (lfTrace) lfTrace.update({ output: { error: error.message }, level: "ERROR" });
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal Error", message: error.message });
    } else {
      try { res.write(`data: {"error":"${error.message}"}\n\n`); res.end(); } catch {}
    }
  }
}

// ── GET /v1/agent/chat ──
// Frontend calls this to fetch chat history by ownerId + mark + promptId

export async function handleAgentChatGet(req: Request, res: Response): Promise<void> {
  try {
    const agentMemoryId = (req.query.agentMemoryId as string) || "";
    const ownerId = (req.query.ownerId as string) || "";
    const mark = (req.query.mark as string) || "";
    const promptId = (req.query.promptId as string) || "";

    let messages: any[] = [];
    if (agentMemoryId) {
      messages = await loadMemoryById(agentMemoryId);
    } else {
      const memoryId = [ownerId, mark, promptId].filter(Boolean).join("_") || "";
      if (memoryId) {
        messages = await loadMemoryById(memoryId);
      }
    }

    res.json({
      success: true,
      data: {
        memoryId: agentMemoryId || [ownerId, mark, promptId].filter(Boolean).join("_") || "",
        messages: messages.map((m) => ({
          _id: m._id || randomUUID(),
          role: m.role,
          content: m.content,
          timestamp: m.timestamp || new Date().toISOString(),
        })),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error("[AgentChatGet] Error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
}

// ── POST /v1/agent/chat ──
// Frontend calls this to send a message (compatible format)

export async function handleAgentChatPost(req: Request, res: Response): Promise<void> {
  const { prompt, message } = req.body || {};
  const userMessage = prompt?.trim() || message?.trim();
  const { stream, mode } = req.query as Record<string, string | undefined>;
  const model = (req.query.model as string) || req.body.model;
  const reasoningEffort = (req.query.reasoningEffort as string) || req.body.reasoningEffort;
  const integrationId = req.body.integrationId || (req.query.integrationId as string);
  const temperature = req.body.temperature;

  const agentMemoryId = (req.query.agentMemoryId as string) || req.body.agentMemoryId;
  let promptId = (req.query.promptId as string) || req.body.promptId || "";
  let mark = (req.query.mark as string) || req.body.mark || "";
  let ownerId = (req.query.ownerId as string) || req.body.ownerId || "";

  if (agentMemoryId) {
    const { getChatSettingById } = await import("../memory/index.js");
    const doc = await getChatSettingById(agentMemoryId);
    if (!doc) {
      res.status(400).json({ success: false, error: "AgentMemory not found" });
      return;
    }
    if (!promptId) promptId = doc.promptId || "";
    if (!mark) mark = doc.mark || "";
    if (!ownerId) ownerId = doc.ownerId || "";
  }

  if (!userMessage) {
    res.status(400).json({ success: false, error: "prompt is required in body" });
    return;
  }

  let systemPrompt = req.body.systemPrompt || "";
  let resolvedIntegrationId = "";
  let resolvedModel = model || undefined;
  let resolvedTemperature = temperature;
  let resolvedReasoningEffort = reasoningEffort || undefined;
  let publishTools: string[] = [];

  if (promptId && !promptId.startsWith("builtin:")) {
    try {
      const { getAgentPublish } = await import("./utils/getAgentPublish.js");
      const publishConfig = await getAgentPublish(promptId);
      if (publishConfig) {
        systemPrompt = publishConfig.systemPrompt;
        resolvedIntegrationId = publishConfig.integrationId;
        resolvedModel = publishConfig.model;
        resolvedTemperature = publishConfig.temperature;
        resolvedReasoningEffort = publishConfig.reasoningEffort;
        publishTools = publishConfig.tools;
        if (!ownerId) ownerId = publishConfig.ownerId;
      } else {
        const { getPromptById } = await import("../prompts/services.js");
        if (ownerId) {
          const promptDoc = await getPromptById(ownerId, promptId);
          if (promptDoc) systemPrompt = promptDoc.content;
        }
      }
    } catch (err) {
      console.error("[AgentChatPost] Error resolving promptId:", promptId, err);
    }
  }

  if (!systemPrompt) {
    systemPrompt = "Eres un asistente útil y experto en Kubernetes, infraestructura cloud y plataformas.";
  }

  const memoryId = agentMemoryId || [ownerId, mark, promptId].filter(Boolean).join("_") || playgroundGenId();

  req.body = {
    prompt: userMessage,
    systemPrompt,
    integrationId: resolvedIntegrationId,
    model: resolvedModel,
    temperature: resolvedTemperature != null ? parseFloat(resolvedTemperature) : undefined,
    stream: stream === "true",
    maxTokens: req.body.maxTokens,
    reasoningEffort: resolvedReasoningEffort,
    memoryId,
    ownerId,
    mark,
    promptId: promptId || "",
    _agentPublishTools: publishTools.length > 0 ? publishTools : undefined,
  };

  return handleChatPlayground(req, res);
}
