import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

export type SupportedTopic = "sandbox" | "portfolio management" | "trading" | "ai" | "general";

export interface TredOpsSection {
  title: string;
  topic: SupportedTopic;
  content: string;
}

const TOPIC_MAP: Record<string, SupportedTopic> = {
  "sandbox tredops": "sandbox",
  sandbox: "sandbox",
  "managment of the porfilio using ai": "portfolio management",
  "portfolio management": "portfolio management",
  trading: "trading",
  ai: "ai",
  general: "general",
  tredops: "general",
};

function getContextFilePath(): string {
  return join(__dirname, "TREDOPS_CONTEXT.md");
}

function readTredOpsContext(): string {
  return readFileSync(getContextFilePath(), "utf-8");
}

function mapTitleToTopic(title: string): SupportedTopic {
  const lowerTitle = title.toLowerCase();
  for (const [key, topic] of Object.entries(TOPIC_MAP)) {
    if (lowerTitle.includes(key)) return topic;
  }
  return "general";
}

export function parseTredOpsSections(): TredOpsSection[] {
  const content = readTredOpsContext();
  const lines = content.split("\n");
  const sections: TredOpsSection[] = [];

  let currentTitle = "General";
  let currentTopic: SupportedTopic = "general";
  let currentContent: string[] = [];
  let inSection = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("## ")) {
      if (inSection && currentContent.length > 0) {
        sections.push({
          title: currentTitle.replace(/^#+\s*/, "").trim(),
          topic: currentTopic,
          content: currentContent.join("\n").trim(),
        });
      }
      currentTitle = trimmed.replace(/^##+\s*/, "");
      currentTopic = mapTitleToTopic(currentTitle);
      currentContent = [];
      inSection = true;
    } else if (trimmed.startsWith("### ")) {
      currentTitle = trimmed.replace(/^###+\s*/, "");
    } else if (inSection && trimmed) {
      currentContent.push(line);
    }
  }

  if (inSection && currentContent.length > 0) {
    sections.push({
      title: currentTitle.replace(/^#+\s*/, "").trim(),
      topic: currentTopic,
      content: currentContent.join("\n").trim(),
    });
  }

  return sections;
}

export function getSectionsByTopic(topic?: SupportedTopic | string): TredOpsSection[] {
  const sections = parseTredOpsSections();
  if (!topic || topic === "general") return sections;

  const normalizedTopic = topic.toLowerCase();
  return sections.filter(
    (s) =>
      s.topic.toLowerCase() === normalizedTopic ||
      s.topic.toLowerCase().includes(normalizedTopic) ||
      normalizedTopic.includes(s.topic.toLowerCase()),
  );
}

export function getTredOpsInfo(topic?: string): string {
  const sections = getSectionsByTopic(topic);
  if (sections.length === 0) return "No information found for the requested topic.";
  return sections.map((s) => `## ${s.title}\n\n${s.content}`).join("\n\n");
}
