export const authConfig = {
  jwtSecret: process.env.JWT_SECRET || "change-me-in-production",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "24h",
};

export const config = {
  authJwtSecret: process.env.AUTH_JWT_SECRET || '',
  redisUri: process.env.REDIS_URI,
  githubToken: process.env.GITHUB_TOKEN,
  outlineApiKey: process.env.OUTLINE_DOC || '',
  outlineUrl: process.env.OUTLINE_URL || 'http://localhost:3001',
  outlineMcpUrl: process.env.OUTLINE_MCP_URL || (process.env.OUTLINE_URL
    ? `${process.env.OUTLINE_URL.replace(/\/+$/, '')}/mcp`
    : 'http://localhost:3001/mcp'),
};
