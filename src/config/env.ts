export const config = {
  authJwtSecret: process.env.AUTH_JWT_SECRET || '',
  redisUri: process.env.REDIS_URI,
  githubToken: process.env.GITHUB_TOKEN,
};
