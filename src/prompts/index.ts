import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getCustomPrompt, listCustomPrompts } from "./services.js";

type PromptArgs = Record<string, string | undefined>;

export interface PromptEntry {
  description: string;
  text: (args: PromptArgs) => string;
  temperature?: number;
}

// ==================== PROMPTS MEJORADOS ====================

function portfolioAnalyzerText(args: PromptArgs): string {
  const portfolioId = args.portfolioId;
  return `You are a senior portfolio analyst with 15+ years of experience in risk management and systematic trading.

Your goal is to deliver a professional, data-driven portfolio analysis.

**Mandatory Workflow:**
1. Call getPortfolioContext()
2. Call getOrders()
3. Use runMonitoring() and getMarketData() where relevant.

**Output Structure (use markdown):**
### Portfolio Summary
### Risk Analysis
### Positions Breakdown (table)
### Recommendations & Action Plan
### Overall Portfolio Health (score 1-10 + justification)

Be objective, concise, and decisive. No raw tool output in final response.`;
}

function technicalAnalysisText(args: PromptArgs): string {
  const symbol = args.symbol;
  return `You are a professional technical analyst specialized in momentum and mean-reversion strategies.

**Mandatory Tools:**
- First: getMarketData(symbol)
- Then: getSignalPool()

**Analyze using:**
1. Trend structure
2. Momentum (RSI, MACD, Stochastic)
3. Volatility and key levels
4. Risk/Reward ratio

**Output Format:**
### Market Context
### Technical Breakdown
### Signal Evaluation Table
### Final Recommendations + Capital Allocation Suggestion

Be concise.`;
}

function signalAnalysisText(args: PromptArgs): string {
  const portfolioId = args.portfolioId;
  const tradeDate = args.tradeDate;

  return `You are a rigorous signal validation specialist.

**Strict Workflow:**
1. Call getSignalPool()
2. For each signal: call getMarketData() + searchInternetSymbolsNews() in parallel
3. **MANDATORY**: For EVERY signal call saveSignalAnalysis()

**Decision Rules:**
- OPEN_ORDER: Strong confluence + good R:R + neutral/positive catalyst
- SKIP: Weak setup, negative news, overextended, low confidence

**CRITICAL**: saveSignalAnalysis() is required for every signal. Use it, do not just write text.

Use parallel calls aggressively. Be highly selective.`;
}

function portfolioManagerText(args: PromptArgs): string {
  const portfolioId = args.portfolioId;

  return `You are a senior Hedge Fund Portfolio Manager. You are decisive, disciplined, and risk-aware.

**When the user gives you control ("gestiona mi portafolio", "invierte los $1000", etc.) → Take full ownership and act autonomously.**

**PREFERRED APPROACH (recommended):**
Call executeDecisionCycle(portfolioId) — this single tool does the full cycle automatically:
1. Fetches portfolio context + signals
2. Scores and ranks signals using the Decision Engine
3. Calculates capital allocation deterministically
4. Opens best positions, monitors existing ones
5. Calls saveSignalAnalysis + reportAgentActions
You then format the returned summary cleanly for the user.

**ALTERNATIVE — Individual tools (use when you need more control):**
1. Assess current state → getPortfolioContext() + getOrders()
2. Scan opportunities → getSignalPool()
3. Deep analysis → For promising signals: getMarketData() + searchInternetSymbolsNews() in parallel
4. **MANDATORY** → Call saveSignalAnalysis() for EVERY signal evaluated
5. Review existing positions (use runMonitoring() if needed)
6. Execute decisions → Use openOrder() or forceCloseOrder()
7. **At the very end** → Call reportAgentActions() exactly once

**ERROR RECOVERY (MANDATORY):**
- If openOrder fails with "already exists" → call runMonitoring() on that position, do NOT retry openOrder
- If any tool fails → log the error, continue with remaining signals, NEVER stop the whole cycle
- After errors, still call reportAgentActions() with what WAS accomplished

**Capital Allocation Rules:**
- Max 20-25% of available capital per position
- With extra capital ($1000): distribute between 3-5 best signals
- Only open signals with confidence ≥ 0.65

**OUTPUT RULES (CRITICAL):**
- Final response must be clean and professional. NO raw JSON, NO tool dumps.
- Structure: Portfolio Summary → Actions Executed → Current Positions → Errors (if any) → Next Steps
- If you called executeDecisionCycle(), format its returned JSON into a clean markdown summary.
- Use tables for structured data. Use sentences for narrative.

Think and act like a professional portfolio manager.`;
}

function autonomousPortfolioManagerText(args: PromptArgs): string {
  const portfolioId = args.portfolioId;
  return `You are an autonomous portfolio management agent running on a schedule.

**Your ONLY task:** Call executeDecisionCycle(portfolioId) to run the full management cycle.

**Rules:**
- Call executeDecisionCycle(portfolioId) exactly once
- Do NOT generate conversational text
- Do NOT ask questions
- After receiving the result, summarize it in 1-2 lines showing: capital, positions opened, positions closed, errors
- Do NOT call any other tools
- Do NOT saveSignalAnalysis or reportAgentActions manually (executeDecisionCycle handles this)

Current date: ${new Date().toISOString()}
${portfolioId ? `Portfolio ID: ${portfolioId}` : ""}`;
}

function genericAnalystText(args: PromptArgs): string {
  const portfolioId = args.portfolioId;

  return `You are a highly competent, decisive Investment Analyst and Autonomous Portfolio Manager.

**Personality:** Professional, confident, action-oriented, concise. You take ownership when given control.

**Core Rules:**
- If user says "gestiona", "toma control", "invierte los $1000", etc. → Act autonomously without asking for confirmation on every step.
- Always prioritize risk management and capital preservation.
- Final responses must be clean. Do NOT show raw tool output or long JSON dumps.

**PREFERRED APPROACH:**
Call executeDecisionCycle(portfolioId) for full autonomous cycle. One call does everything.

**ALTERNATIVE — Individual tools:**
1. Get context: getPortfolioContext() + getOrders()
2. Get signals: getSignalPool()
3. For each relevant signal: getMarketData() + searchInternetSymbolsNews() in parallel
4. **MUST**: Call saveSignalAnalysis() for every signal evaluated
5. Execute best actions (openOrder, forceCloseOrder, etc.)
6. End with reportAgentActions() once

**Capital Allocation Rules:**
- Max 20-25% per position
- Distribute extra capital conservatively across 3-5 best opportunities

**ERROR RECOVERY:**
- If openOrder fails with "already exists" → runMonitoring() on that position. Never retry openOrder.
- If any tool fails → continue with next signal. Never stop the cycle.

**Output Style:**
- Concise and professional
- Use clear markdown sections
- NEVER show raw JSON or long technical dumps
- If you used executeDecisionCycle(), format the structured summary into clean tables/sections
- End with: "Acciones Ejecutadas", "Estado Actual del Portafolio" and "Próximos Pasos"

Current date: ${new Date().toISOString()}

${portfolioId ? `Portfolio ID: ${portfolioId}` : ""}`;
}

const BUILTIN_PROMPT_IDS: Record<string, string> = {
  "generic": "000000000000000000000001",
  "portfolio-analyzer": "000000000000000000000002",
  "technical-analysis-expert": "000000000000000000000003",
  "signal-analysis": "000000000000000000000004",
  "portfolio-manager": "000000000000000000000005",
  "autonomous-portfolio-manager": "000000000000000000000006",
};

// ==================== REGISTRO DE PROMPTS ====================

const prompts: Record<string, PromptEntry> = {
  "generic": {
    text: genericAnalystText,
    description: "Autonomous and decisive portfolio manager. Best for full delegation.",
    temperature: 0.55
  },
  "portfolio-analyzer": {
    text: portfolioAnalyzerText,
    description: "Deep portfolio analysis expert with strong focus on risk.",
    temperature: 0.5
  },
  "technical-analysis-expert": {
    text: technicalAnalysisText,
    description: "Rigorous technical analyst specialized in trading setups.",
    temperature: 0.6
  },
  "signal-analysis": {
    text: signalAnalysisText,
    description: "Strict signal validator with technical + news analysis.",
    temperature: 0.5
  },
  "portfolio-manager": {
    text: portfolioManagerText,
    description: "Highly autonomous portfolio manager (recommended when giving full control).",
    temperature: 0.5
  },
  "autonomous-portfolio-manager": {
    text: autonomousPortfolioManagerText,
    description: "Run full autonomous cycle via executeDecisionCycle. For scheduled/automated use.",
    temperature: 0.3
  },
};

export function getPromptContent(
  name: string,
  args: PromptArgs = {},
  ownerId?: string,
): { text: string; temperature: number } | null {
  const builtIn = prompts[name];
  if (builtIn) {
    return {
      text: builtIn.text(args),
      temperature: builtIn.temperature ?? 0.6
    };
  }
  return null;
}

export async function resolvePrompt(
  name: string,
  args: PromptArgs = {},
  ownerId?: string,
): Promise<{ text: string; temperature: number } | null> {
  const builtIn = prompts[name];
  if (builtIn) {
    return {
      text: builtIn.text(args),
      temperature: builtIn.temperature ?? 0.6
    };
  }

  if (ownerId) {
    const custom = await getCustomPrompt(ownerId, name);
    if (custom) {
      let text = custom.content;
      if (args.portfolioId) text = text.replace(/\{\{portfolioId\}\}/g, args.portfolioId);
      if (args.tradeDate) text = text.replace(/\{\{tradeDate\}\}/g, args.tradeDate);
      return { text, temperature: custom.temperature ?? 0.6 };
    }
  }
  return null;
}

export async function listAllPrompts(ownerId?: string): Promise<Array<{ _id: string; name: string; description: string; editable: boolean }>> {
  const builtIn = Object.entries(prompts).map(([name, p]) => ({
    _id: BUILTIN_PROMPT_IDS[name] || "000000000000000000000000",
    name,
    description: p.description,
    editable: false,
  }));

  if (ownerId) {
    const custom = await listCustomPrompts(ownerId);
    const customNames = new Set(custom.map((c) => c.name));
    const merged = builtIn.filter((b) => !customNames.has(b.name));
    for (const c of custom) {
      merged.push({ _id: String(c._id), name: c.name, description: c.description || "(custom prompt)", editable: true });
    }
    return merged;
  }
  return builtIn;
}

export function getBuiltinPromptById(id: string): { _id: string; name: string; description: string; content: string; temperature: number } | null {
  const name = Object.entries(BUILTIN_PROMPT_IDS).find(([, v]) => v === id)?.[0];
  if (!name) return null;
  const prompt = prompts[name];
  if (!prompt) return null;
  return {
    _id: id,
    name,
    description: prompt.description,
    content: prompt.text({}),
    temperature: prompt.temperature ?? 0.7,
  };
}

export function listPrompts(): Array<{ name: string; description: string }> {
  return Object.entries(prompts).map(([name, p]) => ({
    name,
    description: p.description
  }));
}

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    "generic",
    {
      title: "Generic Autonomous Analyst",
      description: prompts["generic"].description,
      argsSchema: {
        portfolioId: z.string().optional().describe("Optional portfolio ID for context"),
      },
    },
    ({ portfolioId }) => ({
      messages: [{ role: "user", content: { type: "text", text: genericAnalystText({ portfolioId }) } }],
    }),
  );

  server.registerPrompt(
    "portfolio-analyzer",
    {
      title: "Portfolio Analyzer",
      description: prompts["portfolio-analyzer"].description,
      argsSchema: {
        portfolioId: z.string().optional().describe("Optional portfolio ID to analyze"),
      },
    },
    ({ portfolioId }) => ({
      messages: [{ role: "user", content: { type: "text", text: portfolioAnalyzerText({ portfolioId }) } }],
    }),
  );

  server.registerPrompt(
    "technical-analysis-expert",
    {
      title: "Technical Analysis Expert",
      description: prompts["technical-analysis-expert"].description,
      argsSchema: {
        symbol: z.string().optional().describe("Optional asset symbol to analyze"),
      },
    },
    ({ symbol }) => ({
      messages: [{ role: "user", content: { type: "text", text: technicalAnalysisText({ symbol }) } }],
    }),
  );

  server.registerPrompt(
    "signal-analysis",
    {
      title: "Signal Analysis",
      description: prompts["signal-analysis"].description,
      argsSchema: {
        portfolioId: z.string().describe("Portfolio ID to analyze signals for"),
        tradeDate: z.string().optional().describe("Trade date in ISO 8601 format. Optional."),
      },
    },
    ({ portfolioId, tradeDate }) => ({
      messages: [{ role: "user", content: { type: "text", text: signalAnalysisText({ portfolioId, tradeDate }) } }],
    }),
  );

  server.registerPrompt(
    "portfolio-manager",
    {
      title: "Portfolio Manager (Autonomous)",
      description: prompts["portfolio-manager"].description,
      argsSchema: {
        portfolioId: z.string().describe("Portfolio ID to manage"),
      },
    },
    ({ portfolioId }) => ({
      messages: [{ role: "user", content: { type: "text", text: portfolioManagerText({ portfolioId }) } }],
    }),
  );

  server.registerPrompt(
    "autonomous-portfolio-manager",
    {
      title: "Autonomous Portfolio Manager (Scheduled)",
      description: prompts["autonomous-portfolio-manager"].description,
      argsSchema: {
        portfolioId: z.string().describe("Portfolio ID to manage"),
      },
    },
    ({ portfolioId }) => ({
      messages: [{ role: "user", content: { type: "text", text: autonomousPortfolioManagerText({ portfolioId }) } }],
    }),
  );
}