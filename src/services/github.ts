const GITHUB_API = 'https://api.github.com';

interface RequestOptions {
  method?: string;
  body?: unknown;
}

export interface GitHubIssue {
  id: number;
  number: number;
  title: string;
  state: string;
  body: string;
  html_url: string;
  created_at: string;
  updated_at: string;
  user: { login: string } | null;
  comments: number;
  labels: Array<{ name: string }>;
  pull_request?: unknown;
}

export interface GitHubComment {
  id: number;
  body: string;
  user: { login: string } | null;
  created_at: string;
  updated_at: string;
}

export interface SearchResult {
  total_count: number;
  items: GitHubIssue[];
}

async function request<T>(path: string, opts?: RequestOptions): Promise<T> {
  const res = await fetch(`${GITHUB_API}${path}`, {
    method: opts?.method || 'GET',
    headers: {
      Accept: 'application/vnd.github.v3+json',
    },
    body: opts?.body ? JSON.stringify(opts.body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub API error ${res.status}: ${text}`);
  }

  return res.json() as Promise<T>;
}

export function searchIssues(
  query: string,
  owner: string,
  repo: string,
  opts?: { state?: string; per_page?: number },
): Promise<SearchResult> {
  const state = opts?.state || 'open';
  const perPage = opts?.per_page || 20;
  const q = `repo:${owner}/${repo} ${query} is:issue state:${state}`;
  return request<SearchResult>(`/search/issues?q=${encodeURIComponent(q)}&per_page=${perPage}&sort=created&order=desc`);
}

export function getIssueDetails(owner: string, repo: string, issueNumber: number): Promise<GitHubIssue> {
  return request<GitHubIssue>(`/repos/${owner}/${repo}/issues/${issueNumber}`);
}

export function getIssueComments(owner: string, repo: string, issueNumber: number, perPage = 30): Promise<GitHubComment[]> {
  return request<GitHubComment[]>(`/repos/${owner}/${repo}/issues/${issueNumber}/comments?per_page=${perPage}&sort=created&order=asc`);
}

export function getLatestOpenIssues(owner: string, repo: string, perPage = 20, state = 'open'): Promise<SearchResult> {
  const q = `repo:${owner}/${repo} is:issue state:${state}`;
  return request<SearchResult>(`/search/issues?q=${encodeURIComponent(q)}&per_page=${perPage}&sort=created&order=desc`);
}

export function findResolvedIssues(query: string, owner: string, repo: string): Promise<SearchResult> {
  const q = `repo:${owner}/${repo} ${query} is:issue state:closed`;
  return request<SearchResult>(`/search/issues?q=${encodeURIComponent(q)}&per_page=20&sort=updated&order=desc`);
}
