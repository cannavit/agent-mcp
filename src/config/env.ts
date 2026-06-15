export const authConfig = {
  jwtSecret: process.env.JWT_SECRET || "change-me-in-production",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "24h",
};

export const config = {
  authJwtSecret: process.env.AUTH_JWT_SECRET || '',
  redisUri: process.env.REDIS_URI,
  githubToken: process.env.GITHUB_TOKEN,
};
