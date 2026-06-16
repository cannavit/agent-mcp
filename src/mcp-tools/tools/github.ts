import type { MCPTool } from './types.js';
import {
  searchIssues as apiSearchIssues,
  getIssueDetails as apiGetIssueDetails,
  getIssueComments as apiGetIssueComments,
  getLatestOpenIssues as apiGetLatestOpenIssues,
  findResolvedIssues as apiFindResolvedIssues,
} from '../../services/github.js';

const DEFAULT_OWNER = 'kubernetes';
const DEFAULT_REPO = 'kubernetes';

function pick<T extends object>(obj: T, ...keys: (keyof T)[]): Partial<T> {
  const out: Partial<T> = {};
  for (const k of keys) {
    if (k in obj) out[k] = obj[k];
  }
  return out;
}

export const gitHubSearchIssuesTool: MCPTool = {
  name: 'gitHubSearchIssues',
  description: 'Search GitHub issues by keywords within a repository. Returns matching open issues sorted by creation date.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search keywords (e.g. "keda hpa scaling")' },
      owner: { type: 'string', description: 'Repository owner (default: kubernetes)' },
      repo: { type: 'string', description: 'Repository name (default: kubernetes)' },
      per_page: { type: 'number', description: 'Results per page (default: 20)' },
    },
    required: ['query'],
  },
  handler: async (input) => {
    const query = input.query as string;
    if (!query) return { success: false, error: 'query is required' };
    const owner = (input.owner as string) || DEFAULT_OWNER;
    const repo = (input.repo as string) || DEFAULT_REPO;
    const per_page = (input.per_page as number) || 20;

    const result = await apiSearchIssues(query, owner, repo, { per_page });
    const items = result.items.map((i) => pick(i, 'number', 'title', 'state', 'user', 'comments', 'created_at', 'html_url'));
    return JSON.stringify({ total_count: result.total_count, items }, null, 2);
  },
};

export const gitHubIssueDetailsTool: MCPTool = {
  name: 'gitHubIssueDetails',
  description: 'Get full metadata and body of a specific GitHub issue by its number.',
  inputSchema: {
    type: 'object',
    properties: {
      issue_number: { type: 'number', description: 'Issue number (e.g. 129625)' },
      owner: { type: 'string', description: 'Repository owner (default: kubernetes)' },
      repo: { type: 'string', description: 'Repository name (default: kubernetes)' },
    },
    required: ['issue_number'],
  },
  handler: async (input) => {
    const issueNumber = input.issue_number as number;
    if (!issueNumber) return { success: false, error: 'issue_number is required' };
    const owner = (input.owner as string) || DEFAULT_OWNER;
    const repo = (input.repo as string) || DEFAULT_REPO;

    const issue = await apiGetIssueDetails(owner, repo, issueNumber);
    const picked = pick(issue, 'number', 'title', 'state', 'user', 'comments', 'created_at', 'updated_at', 'html_url', 'labels', 'body');
    return JSON.stringify(picked, null, 2);
  },
};

export const gitHubIssueCommentsTool: MCPTool = {
  name: 'gitHubIssueComments',
  description: 'Get the full discussion/comments thread of a GitHub issue.',
  inputSchema: {
    type: 'object',
    properties: {
      issue_number: { type: 'number', description: 'Issue number (e.g. 129625)' },
      owner: { type: 'string', description: 'Repository owner (default: kubernetes)' },
      repo: { type: 'string', description: 'Repository name (default: kubernetes)' },
      per_page: { type: 'number', description: 'Comments per page (default: 30)' },
    },
    required: ['issue_number'],
  },
  handler: async (input) => {
    const issueNumber = input.issue_number as number;
    if (!issueNumber) return { success: false, error: 'issue_number is required' };
    const owner = (input.owner as string) || DEFAULT_OWNER;
    const repo = (input.repo as string) || DEFAULT_REPO;
    const per_page = (input.per_page as number) || 30;

    const comments = await apiGetIssueComments(owner, repo, issueNumber, per_page);
    const picked = comments.map((c) => pick(c, 'id', 'user', 'body', 'created_at'));
    return JSON.stringify(picked, null, 2);
  },
};

export const gitHubLatestOpenIssuesTool: MCPTool = {
  name: 'gitHubLatestOpenIssues',
  description: 'Get the latest N issues from a repository, sorted by creation date. Filter by state: open or closed.',
  inputSchema: {
    type: 'object',
    properties: {
      owner: { type: 'string', description: 'Repository owner (default: kubernetes)' },
      repo: { type: 'string', description: 'Repository name (default: kubernetes)' },
      per_page: { type: 'number', description: 'Number of issues (default: 20)' },
      state: { type: 'string', description: 'Issue state: open or closed (default: open)' },
    },
    required: [],
  },
  handler: async (input) => {
    const owner = (input.owner as string) || DEFAULT_OWNER;
    const repo = (input.repo as string) || DEFAULT_REPO;
    const per_page = (input.per_page as number) || 20;
    const state = (input.state as string) || 'open';

    const result = await apiGetLatestOpenIssues(owner, repo, per_page, state);
    const items = result.items.map((i) => pick(i, 'number', 'title', 'state', 'user', 'comments', 'created_at', 'html_url'));
    return JSON.stringify({ total_count: result.total_count, items }, null, 2);
  },
};

export const gitHubFindResolvedIssuesTool: MCPTool = {
  name: 'gitHubFindResolvedIssues',
  description: 'Search for resolved (closed) issues matching keywords, useful for finding prior solutions and workarounds.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search keywords (e.g. "keda hpa scaling")' },
      owner: { type: 'string', description: 'Repository owner (default: kubernetes)' },
      repo: { type: 'string', description: 'Repository name (default: kubernetes)' },
    },
    required: ['query'],
  },
  handler: async (input) => {
    const query = input.query as string;
    if (!query) return { success: false, error: 'query is required' };
    const owner = (input.owner as string) || DEFAULT_OWNER;
    const repo = (input.repo as string) || DEFAULT_REPO;

    const result = await apiFindResolvedIssues(query, owner, repo);
    const items = result.items.map((i) => pick(i, 'number', 'title', 'user', 'comments', 'created_at', 'updated_at', 'html_url'));
    return JSON.stringify({ total_count: result.total_count, items }, null, 2);
  },
};

export const gitHubToolDefinitions = [
  { name: gitHubSearchIssuesTool.name, description: gitHubSearchIssuesTool.description, inputSchema: gitHubSearchIssuesTool.inputSchema },
  { name: gitHubIssueDetailsTool.name, description: gitHubIssueDetailsTool.description, inputSchema: gitHubIssueDetailsTool.inputSchema },
  { name: gitHubIssueCommentsTool.name, description: gitHubIssueCommentsTool.description, inputSchema: gitHubIssueCommentsTool.inputSchema },
  { name: gitHubLatestOpenIssuesTool.name, description: gitHubLatestOpenIssuesTool.description, inputSchema: gitHubLatestOpenIssuesTool.inputSchema },
  { name: gitHubFindResolvedIssuesTool.name, description: gitHubFindResolvedIssuesTool.description, inputSchema: gitHubFindResolvedIssuesTool.inputSchema },
];
