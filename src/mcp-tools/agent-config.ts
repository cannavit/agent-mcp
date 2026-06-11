export interface SubAgentConfig {
  id: string;
  name: string;
  systemPrompt: string;
  mcp: string[];
  integrationId?: string;
  providerId?: string;
  model?: string;
}

export const subAgentsRegistry: Record<string, SubAgentConfig> = {
  OpenOrdersAnalyst: {
    id: "OpenOrdersAnalyst",
    name: "OpenOrdersAnalyst",
    systemPrompt: "Eres un sub-agente especializado en análisis de portafolio y posiciones abiertas. Tu responsabilidad es obtener datos del portafolio, analizar el riesgo y las posiciones actuales. IDIOMA: SIEMPRE responde en ESPAÑOL.",
    mcp: ["MCP-Porfolio-context", "MCP-Orders", "MCP-MarketData"],
    integrationId: "69f9be8850bfb8963faee28c",
    providerId: "llama",
    model: "gpt-oss-20b",
  },
  InvestOpportunitiesResearcher: {
    id: "InvestOpportunitiesResearcher",
    name: "InvestOpportunitiesResearcher",
    systemPrompt: "Eres un sub-agente especializado en identificar oportunidades de inversión basadas en señales de trading de bots. IDIOMA: SIEMPRE responde en ESPAÑOL.",
    mcp: ["MCP-Orders", "MCP-MarketData", "MCP-Singal-Pool"],
    integrationId: "69f9be8850bfb8963faee28c",
    providerId: "llama",
    model: "gpt-oss-20b",
  },
  CapitalAllocator: {
    id: "CapitalAllocator",
    name: "CapitalAllocator",
    systemPrompt: "Eres un sub-agente especializado en asignación de capital. Tu responsabilidad es decidir cuánto capital invertir equilibrando riesgo y ganancias. IDIOMA: SIEMPRE responde en ESPAÑOL.",
    mcp: ["MCP-Porfolio-context", "MCP-Orders"],
    integrationId: "69f9be8850bfb8963faee28c",
    providerId: "llama",
    model: "gpt-oss-20b",
  },
};

export const agentConfig = {
  maxParallelSubAgents: 3,
  timeoutPerSubAgent: 30000,
  enableSubAgentFallback: true,
};
