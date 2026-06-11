const reasoningMap: Record<string, {
  effortLevels: string[];
  default: string;
  visible?: boolean;
}> = {
  deepseek: { effortLevels: ["low", "medium", "high", "max"], default: "high", visible: true },
  claude: { effortLevels: ["low", "medium", "high", "max"], default: "high", visible: true },
  anthropic: { effortLevels: ["low", "medium", "high", "max"], default: "high", visible: true },
  gemini: { effortLevels: ["minimal", "low", "medium", "high"], default: "medium", visible: true },
  gemma: { effortLevels: ["minimal", "low", "medium", "high"], default: "medium", visible: true },
  openai: { effortLevels: ["low", "medium", "high", "xhigh"], default: "medium", visible: true },
  gpt: { effortLevels: ["low", "medium", "high", "xhigh"], default: "medium", visible: true },
  qwen: { effortLevels: ["low", "high", "xhigh"], default: "high", visible: true },
  grok: { effortLevels: ["low", "medium", "high"], default: "high", visible: true },
  "x-ai": { effortLevels: ["low", "medium", "high"], default: "high", visible: true },
  kimi: { effortLevels: ["low", "medium", "high", "xhigh"], default: "medium", visible: true },
  moonshotai: { effortLevels: ["low", "medium", "high", "xhigh"], default: "medium", visible: true },
  mistral: { effortLevels: ["low", "medium", "high"], default: "medium", visible: true },
  minimax: { effortLevels: ["low", "high"], default: "high", visible: true },
  tencent: { effortLevels: ["disabled", "low", "high"], default: "high", visible: true },
  xiaomi: { effortLevels: ["low", "medium", "high"], default: "medium", visible: true },
  default: { effortLevels: ["low", "medium", "high"], default: "medium", visible: true },
};

export function getReasoningModes(modelId: string) {
  const idLower = modelId.toLowerCase();

  for (const [key, config] of Object.entries(reasoningMap)) {
    if (idLower.includes(key)) {
      return {
        supported: true,
        configurableEffort: true,
        effortLevels: config.effortLevels,
        defaultEffort: config.default,
        visible: config.visible ?? true,
      };
    }
  }

  const hasReasoningTerm = /\b(reasoning|r1|r2|think)\b/.test(idLower);
  if (hasReasoningTerm) {
    return {
      supported: true,
      configurableEffort: false,
      effortLevels: ['on'],
      defaultEffort: 'on',
    };
  }

  return null;
}
