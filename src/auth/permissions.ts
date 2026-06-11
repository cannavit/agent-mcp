export interface PermissionRule {
  method: string | string[];
  path: string;
  roles?: string[];
  limitRequestMin?: number;
}

export const permissionMap: Record<string, PermissionRule[]> = {
  execute_agent: [
    { method: 'POST', path: '/', roles: ['user', 'admin'], limitRequestMin: 30 },
    { method: 'POST', path: '/v1/agent/chat', roles: ['user', 'admin'], limitRequestMin: 10 },
    { method: 'POST', path: '/v1/agent/chat/playground', roles: ['user', 'admin'], limitRequestMin: 10 },
    { method: 'POST', path: '/v1/agent/tasks/:id/run', roles: ['user', 'admin'], limitRequestMin: 5 },
  ],
  agents_task: [
    { method: 'GET', path: '/v1/agent/tasks', roles: ['user', 'admin'] },
    { method: 'GET', path: '/v1/agent/tasks/:id', roles: ['user', 'admin'] },
    { method: 'POST', path: '/v1/agent/tasks', roles: ['user', 'admin'] },
    { method: 'PUT', path: '/v1/agent/tasks/:id', roles: ['user', 'admin'] },
    { method: 'DELETE', path: '/v1/agent/tasks/:id', roles: ['user', 'admin'] },
    { method: 'GET', path: '/api/v1/task/status/stream', roles: ['user', 'admin'] },
  ],
  mcp_read: [
    { method: 'GET', path: '/tools', roles: ['user', 'admin'], limitRequestMin: 60 },
    { method: 'GET', path: '/', roles: ['user', 'admin'], limitRequestMin: 60 },
    { method: 'GET', path: '/v1/agent/chat', roles: ['user', 'admin'], limitRequestMin: 30 },
    { method: 'GET', path: '/v1/agent/prompts', roles: ['user', 'admin'] },
    { method: 'GET', path: '/v1/agent/prompt', roles: ['user', 'admin'] },
    { method: 'GET', path: '/v1/agent/tasks', roles: ['user', 'admin'] },
    { method: 'GET', path: '/v1/agent/tasks/:id', roles: ['user', 'admin'] },
    { method: 'GET', path: '/api/agent-flow/available-models', roles: ['user', 'admin'] },
  ],
  mcp_write: [
    { method: 'POST', path: '/v1/agent/prompts', roles: ['user', 'admin'] },
    { method: 'PUT', path: '/v1/agent/prompts/:id', roles: ['user', 'admin'] },
    { method: 'DELETE', path: '/v1/agent/prompts/:id', roles: ['user', 'admin'] },
    { method: 'POST', path: '/v1/agent/tasks', roles: ['user', 'admin'] },
    { method: 'PUT', path: '/v1/agent/tasks/:id', roles: ['user', 'admin'] },
    { method: 'DELETE', path: '/v1/agent/tasks/:id', roles: ['user', 'admin'] },
    { method: 'DELETE', path: '/', roles: ['user', 'admin'] },
  ],
  manage_tokens: [
    { method: 'POST', path: '/api/integrations/access-token', roles: ['admin'] },
    { method: 'GET', path: '/api/integrations/access-tokens', roles: ['user', 'admin'] },
    { method: 'DELETE', path: '/api/integrations/access-tokens/:id', roles: ['user', 'admin'] },
  ],
};

export type Permission = keyof typeof permissionMap;
