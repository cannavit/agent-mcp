import "dotenv/config";

function getTransportMode(): "stdio" | "http" {
  const mode = process.env.TRANSPORT?.toLowerCase();
  if (mode === "stdio") return "stdio";
  return "http";
}

export const config = {
  transport: getTransportMode(),
  host: process.env.HOST || "0.0.0.0",
  port: Number(process.env.PORT) || 5010,
  database: {
    url: process.env.DATABASE_URL || "mongodb://localhost:27017/KnowledgeBase?authSource=admin&directConnection=true",
  },
  integrationApi: {
    url: process.env.AUTH_INTEGRATION || "http://localhost:4020",
  },
  aesSecret: process.env.AES_ENCRYPT_SECRET || "default-secret-change-in-production-32chars",
};

export default config;
