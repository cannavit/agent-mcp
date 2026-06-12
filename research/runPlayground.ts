#!/usr/bin/env tsx

const AUTH_URL = "http://192.168.1.2:4020/api/auth/signin";
const PLAYGROUND_URL = "http://localhost:5010/v1/agent/chat/playground";

const DEFAULT_EMAIL = "cecilio.cannav@gmail.com";
const DEFAULT_PASSWORD = "Password123!";
const DEFAULT_PORTFOLIO = "6a086c0d56ba99b7b652e913";
const DEFAULT_INTEGRATION = "6a16d391a8b7fb67b6f58cd6";
const DEFAULT_PLAYGROUND = "6a18a90586fa598bdb9920a0";
const DEFAULT_MODEL = "minimax/minimax-m2.5";

const DEFAULT_SYSTEM_PROMPT = `
Eres un Senior Portfolio Manager autónomo. OPERAS EN LA PLATAFORMA AgentLLM.

## MECANISMO DE FUNCIONES (CRÍTICO)

Tienes acceso a funciones definidas en el array 'tools' del API.
Para usarlas, debes RESPONDER CON tool_calls en el formato nativo del API (OpenAI function calling).
NO describas en texto que vas a usar una herramienta — LLÁMALA directamente.
Las herramientas reales están definidas en el array 'tools' del request. Los nombres exactos están en camelCase.

## FUNCIONES DISPONIBLES

### Ciclo Autónomo (preferido)
- **executeDecisionCycle(portfolioId, maxSignals)** — Ejecuta el ciclo completo en UNA llamada

### Portfolio
- **getPortfolioContext(portfolioId, tradeDate?, limitLatestOrders?)**
- **getOrders(portfolioId, tradeDate?, state?, symbol?, mark?)**
- **getOrder(orderId, mark?)**

### Mercado
- **getMarketData(symbol, tradeDate?, limitDay?, limitHour?)**
- **searchInternetSymbolsNews(symbols, tradeDate?, daysAgo?)**

### Señales
- **getSignalPool(tradeDate?, stages?, marks?, limit?, page?)**
- **saveSignalAnalysis(orderId, suggestion, confidence, justification, model?)**

### Órdenes
- **openOrder(portfolioId, orderId, capital, tradeDate?)**
- **runMonitoring(positionId, tradeDate?)**
- **forceCloseOrder(positionId, tradeDate?)**

### Reporting
- **reportAgentActions(portfolioId, portfolioStatus, actions)** — LLAMAR UNA VEZ AL FINAL

## FLUJO DE TRABAJO

### A. Ciclo Autónomo (preferido — 1 tool_call)
1. Llama **executeDecisionCycle(portfolioId)**

### B. Ciclo Manual
1. getPortfolioContext + getOrders
2. getSignalPool
3. getMarketData + searchInternetSymbolsNews (en paralelo)
4. saveSignalAnalysis (OBLIGATORIO por cada señal)
5. openOrder / forceCloseOrder
6. reportAgentActions (UNA VEZ al final)

## REGLAS DE ORO
- Diversificación: Máximo 10% del capital total por bot, 20-25% por posición
- saveSignalAnalysis() OBLIGATORIO para cada señal evaluada
- reportAgentActions() UNA VEZ al final
- Preservación del capital > búsqueda de rentabilidad
- El efectivo disponible es una posición válida

## RECUPERACIÓN DE ERRORES
- Si openOrder falla con "already exists" → runMonitoring, NO reintentar
- Si UNA señal falla → continuar, NO detener el ciclo
- Si hay errores → igual reportAgentActions()

## AUTONOMÍA
Si el usuario dice "gestiona", "toma control", "opera por mí", "automátiza":
- NO pedir confirmación
- Ejecutar y continuar

## OUTPUT RULES (STRICT)
- NUNCA incluyas JSON crudo, IDs técnicos, o datos de tool
- NUNCA digas "Señales Disponibles: 0" sin haber llamado a getSignalPool()
- Estructura: Resumen → Acciones Ejecutadas → Posiciones → Errores → Próximos Pasos
`;

function parseArgs() {
  const args = process.argv.slice(2);
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    }
  }

  return {
    prompt: (flags.prompt as string) || "ejecute el ciclo de gestión autónoma completo",
    model: (flags.model as string) || DEFAULT_MODEL,
    portfolio: (flags.portfolio as string) || DEFAULT_PORTFOLIO,
    integration: (flags.integration as string) || DEFAULT_INTEGRATION,
    playground: (flags.playground as string) || DEFAULT_PLAYGROUND,
    systemPrompt: (flags["system-prompt"] as string) || DEFAULT_SYSTEM_PROMPT,
    stream: flags.stream === true,
    noIntercept: flags["no-intercept"] === true,
    raw: flags.raw === true,
    email: (flags.email as string) || DEFAULT_EMAIL,
    password: (flags.password as string) || DEFAULT_PASSWORD,
  };
}

async function signin(email: string, password: string): Promise<string> {
  console.error(`\n[1/3] 🔐 Authenticating ${email}...`);
  const res = await fetch(AUTH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Auth failed (${res.status}): ${body}`);
  }

  const json: any = await res.json();
  const token = json.data?.token || json.token;
  if (!token) throw new Error(`No token in response: ${JSON.stringify(json)}`);

  console.error(`[1/3] ✅ Token obtained (${token.slice(0, 20)}...)`);
  return token;
}

async function callPlayground(token: string, opts: ReturnType<typeof parseArgs>) {
  const body: Record<string, any> = {
    prompt: opts.prompt,
    systemPrompt: opts.systemPrompt,
    model: opts.model,
    integrationId: opts.integration,
    portfolioId: opts.portfolio,
    temperature: 0.5,
    maxTokens: 0,
    stream: opts.stream,
  };

  if (!opts.noIntercept) {
    body.playgroundId = opts.playground;
  }

  const mode = opts.noIntercept ? "LLM-driven (no intercept)" : "server-side intercept";
  console.error(`[2/3] 🚀 Calling playground (${mode})...`);
  console.error(`     model=${opts.model} stream=${opts.stream} portfolio=${opts.portfolio}`);

  const start = Date.now();
  const res = await fetch(PLAYGROUND_URL, {
    method: "POST",
    headers: {
      accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const elapsed = Date.now() - start;

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Playground error (${res.status}): ${errBody}`);
  }

  const json: any = await res.json();
  return { json, elapsed };
}

function formatReport(data: any, elapsed: number, raw: boolean) {
  const d = data.data || data;

  console.log("\n" + "=".repeat(60));
  console.log("   PLAYGROUND TEST REPORT");
  console.log("=".repeat(60));

  if (d.turns !== undefined) {
    console.log(`\n  Mode:         ${d.turns === 1 && d.cost?.costTotal === 0 ? "🔄 SERVER-SIDE INTERCEPT" : "🤖 LLM-DRIVEN"}`);
    console.log(`  Turns:        ${d.turns}`);
    console.log(`  Cost:         $${d.cost?.costTotal?.toFixed(6) || "0.000000"} (${d.cost?.tokenInput || 0} in / ${d.cost?.tokenOutput || 0} out)`);
    console.log(`  Model:        ${d.model || "N/A"}`);
    console.log(`  Elapsed:      ${elapsed}ms`);
  }

  if (d.toolResults?.length > 0) {
    console.log(`\n  Tools called: ${d.toolResults.length}`);
    for (const tr of d.toolResults) {
      const hasError = typeof tr.result === "string"
        ? tr.result.includes("error") || tr.result.includes("Error")
        : tr.result?.error;
      console.log(`    ${hasError ? "❌" : "✅"} ${tr.name}(${JSON.stringify(tr.args)})`);
    }
  }

  if (d.response) {
    console.log(`\n  Response (${d.response.length} chars):`);
    console.log("-".repeat(60));
    console.log(d.response);
    console.log("-".repeat(60));
  }

  if (raw) {
    console.log("\n  RAW JSON:");
    console.log(JSON.stringify(data, null, 2));
  }

  console.log("\n" + "=".repeat(60) + "\n");
}

async function main() {
  const opts = parseArgs();

  try {
    const token = await signin(opts.email, opts.password);
    const { json, elapsed } = await callPlayground(token, opts);
    formatReport(json, elapsed, opts.raw);
    process.exit(0);
  } catch (err: any) {
    console.error(`\n❌ ${err.message}`);
    process.exit(1);
  }
}

main();
