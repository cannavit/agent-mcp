import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { Module, type ToolDefinition } from "../base.js";
import {
  searchIssues,
  getIssueDetails,
  getIssueComments,
  getLatestOpenIssues,
  findResolvedIssues,
} from "../../services/github.js";

const DEFAULT_OWNER = "kubernetes";
const DEFAULT_REPO = "kubernetes";

export class GitHubModule extends Module {
  readonly name = "github";

  register(server: McpServer): void {
    server.registerTool(
      "gitHubSearchIssues",
      {
        title: "GitHub Search Issues",
        description: "Search GitHub issues by keywords within a repository. Returns matching open issues sorted by creation date.",
        inputSchema: {
          query: z.string().describe("Search keywords (e.g. 'keda hpa scaling')"),
          owner: z.string().optional().describe("Repository owner (default: kubernetes)"),
          repo: z.string().optional().describe("Repository name (default: kubernetes)"),
          per_page: z.number().optional().describe("Results per page (default: 20)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
        async ({ query, owner, repo, per_page }) => {
        try {
          const result = await searchIssues(query, owner || DEFAULT_OWNER, repo || DEFAULT_REPO, { per_page: per_page || 20 });
          const items = result.items.map((i) => ({
            number: i.number, title: i.title, state: i.state,
            author: i.user?.login, comments: i.comments, created_at: i.created_at, url: i.html_url,
          }));
          return { content: [{ type: "text" as const, text: JSON.stringify({ total_count: result.total_count, items }, null, 2) }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "gitHubIssueDetails",
      {
        title: "GitHub Issue Details",
        description: "Get full metadata and body of a specific GitHub issue by its number.",
        inputSchema: {
          issue_number: z.number().describe("Issue number (e.g. 129625)"),
          owner: z.string().optional().describe("Repository owner (default: kubernetes)"),
          repo: z.string().optional().describe("Repository name (default: kubernetes)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
        async ({ issue_number, owner, repo }) => {
        try {
          const issue = await getIssueDetails(owner || DEFAULT_OWNER, repo || DEFAULT_REPO, issue_number);
          const data = {
            number: issue.number, title: issue.title, state: issue.state,
            author: issue.user?.login, comments: issue.comments,
            created_at: issue.created_at, updated_at: issue.updated_at,
            url: issue.html_url, labels: issue.labels.map((l) => l.name),
            body: issue.body,
          };
          return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "gitHubIssueComments",
      {
        title: "GitHub Issue Comments",
        description: "Get the full discussion/comments thread of a GitHub issue.",
        inputSchema: {
          issue_number: z.number().describe("Issue number (e.g. 129625)"),
          owner: z.string().optional().describe("Repository owner (default: kubernetes)"),
          repo: z.string().optional().describe("Repository name (default: kubernetes)"),
          per_page: z.number().optional().describe("Comments per page (default: 30)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
        async ({ issue_number, owner, repo, per_page }) => {
        try {
          const comments = await getIssueComments(owner || DEFAULT_OWNER, repo || DEFAULT_REPO, issue_number, per_page || 30);
          const data = comments.map((c) => ({
            id: c.id, author: c.user?.login, created_at: c.created_at, body: c.body,
          }));
          return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "gitHubLatestOpenIssues",
      {
        title: "GitHub Latest Issues",
        description: "Get the latest N issues from a repository, sorted by creation date. Filter by state: open or closed.",
        inputSchema: {
          owner: z.string().optional().describe("Repository owner (default: kubernetes)"),
          repo: z.string().optional().describe("Repository name (default: kubernetes)"),
          per_page: z.number().optional().describe("Number of issues (default: 20)"),
          state: z.string().optional().describe("Issue state: open or closed (default: open)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
        async ({ owner, repo, per_page, state }) => {
        try {
          const result = await getLatestOpenIssues(owner || DEFAULT_OWNER, repo || DEFAULT_REPO, per_page || 20, state || 'open');
          const items = result.items.map((i) => ({
            number: i.number, title: i.title, state: i.state, author: i.user?.login,
            comments: i.comments, created_at: i.created_at, url: i.html_url,
          }));
          return { content: [{ type: "text" as const, text: JSON.stringify({ total_count: result.total_count, items }, null, 2) }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );

    server.registerTool(
      "gitHubFindResolvedIssues",
      {
        title: "GitHub Find Resolved Issues",
        description: "Search for resolved (closed) issues matching keywords, useful for finding prior solutions and workarounds.",
        inputSchema: {
          query: z.string().describe("Search keywords (e.g. 'keda hpa scaling')"),
          owner: z.string().optional().describe("Repository owner (default: kubernetes)"),
          repo: z.string().optional().describe("Repository name (default: kubernetes)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
        async ({ query, owner, repo }) => {
        try {
          const result = await findResolvedIssues(query, owner || DEFAULT_OWNER, repo || DEFAULT_REPO);
          const items = result.items.map((i) => ({
            number: i.number, title: i.title, author: i.user?.login,
            comments: i.comments, created_at: i.created_at, updated_at: i.updated_at, url: i.html_url,
          }));
          return { content: [{ type: "text" as const, text: JSON.stringify({ total_count: result.total_count, items }, null, 2) }] };
        } catch (error: any) {
          return { content: [{ type: "text" as const, text: `Error: ${error.message}` }], isError: true };
        }
      },
    );
  }

  listTools(): ToolDefinition[] {
    return [
      {
        name: "gitHubSearchIssues",
        description: "Search GitHub issues by keywords within a repository. Returns matching open issues sorted by creation date.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search keywords (e.g. 'keda hpa scaling')" },
            owner: { type: "string", description: "Repository owner (default: kubernetes)" },
            repo: { type: "string", description: "Repository name (default: kubernetes)" },
            per_page: { type: "number", description: "Results per page (default: 20)" },
          },
          required: ["query"],
        },
      },
      {
        name: "gitHubIssueDetails",
        description: "Get full metadata and body of a specific GitHub issue by its number.",
        inputSchema: {
          type: "object",
          properties: {
            issue_number: { type: "number", description: "Issue number (e.g. 129625)" },
            owner: { type: "string", description: "Repository owner (default: kubernetes)" },
            repo: { type: "string", description: "Repository name (default: kubernetes)" },
          },
          required: ["issue_number"],
        },
      },
      {
        name: "gitHubIssueComments",
        description: "Get the full discussion/comments thread of a GitHub issue.",
        inputSchema: {
          type: "object",
          properties: {
            issue_number: { type: "number", description: "Issue number (e.g. 129625)" },
            owner: { type: "string", description: "Repository owner (default: kubernetes)" },
            repo: { type: "string", description: "Repository name (default: kubernetes)" },
            per_page: { type: "number", description: "Comments per page (default: 30)" },
          },
          required: ["issue_number"],
        },
      },
      {
        name: "gitHubLatestOpenIssues",
        description: "Get the latest N issues from a repository, sorted by creation date. Filter by state: open or closed.",
        inputSchema: {
          type: "object",
          properties: {
            owner: { type: "string", description: "Repository owner (default: kubernetes)" },
            repo: { type: "string", description: "Repository name (default: kubernetes)" },
            per_page: { type: "number", description: "Number of issues (default: 20)" },
            state: { type: "string", description: "Issue state: open or closed (default: open)" },
          },
          required: [],
        },
      },
      {
        name: "gitHubFindResolvedIssues",
        description: "Search for resolved (closed) issues matching keywords, useful for finding prior solutions and workarounds.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search keywords (e.g. 'keda hpa scaling')" },
            owner: { type: "string", description: "Repository owner (default: kubernetes)" },
            repo: { type: "string", description: "Repository name (default: kubernetes)" },
          },
          required: ["query"],
        },
      },
    ];
  }
}
