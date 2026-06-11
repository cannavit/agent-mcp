import * as fs from "node:fs";
import * as path from "node:path";
import type { TredOpsSection, SupportedTopic } from "./types.js";

const CONTEXT_FILE = "TREDOPS_CONTEXT.md";

function findContextFile(): string {
  const candidates = [
    path.join(process.cwd(), "src", "modules", "trading", CONTEXT_FILE),
    path.join(process.cwd(), "dist", "modules", "trading", CONTEXT_FILE),
    path.join(process.cwd(), CONTEXT_FILE),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

const TOPIC_MAP: Record<string, SupportedTopic> = {
  "sandbox tredops": "sandbox",
  "sandbox": "sandbox",
  "managment of the porfilio using ai": "portfolio management",
  "portfolio management": "portfolio management",
  "trading": "trading",
  "ai": "ai",
  "general": "general",
  "tredops": "general",
};

function getContextFilePath(): string {
  return findContextFile();
}

export function readTredOpsContext(): string {
  const filePath = getContextFilePath();
  return fs.readFileSync(filePath, "utf-8");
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

function mapTitleToTopic(title: string): SupportedTopic {
  const lowerTitle = title.toLowerCase();
  for (const [key, topic] of Object.entries(TOPIC_MAP)) {
    if (lowerTitle.includes(key)) return topic;
  }
  return "general";
}

export function getSectionsByTopic(topic: SupportedTopic | string): TredOpsSection[] {
  const sections = parseTredOpsSections();
  if (!topic || topic === "general") return sections;

  const normalizedTopic = topic.toLowerCase();
  return sections.filter(
    (section) =>
      section.topic.toLowerCase() === normalizedTopic ||
      section.topic.toLowerCase().includes(normalizedTopic) ||
      normalizedTopic.includes(section.topic.toLowerCase()),
  );
}

export function formatSectionsResponse(sections: TredOpsSection[]): string {
  if (sections.length === 0) return "No information found for the requested topic.";
  return sections.map((s) => `## ${s.title}\n\n${s.content}`).join("\n\n");
}

export function getTredOpsInfoByTopic(topic?: SupportedTopic | string): string {
  const sections = getSectionsByTopic(topic ?? "general");
  return formatSectionsResponse(sections);
}
