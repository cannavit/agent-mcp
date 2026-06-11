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
  auth: {
    jwtSecret: process.env.AUTH_JWT_SECRET || "",
  },
  database: {
    url: process.env.DATABASE_URL || "mongodb://192.168.1.2:27017/TredOps?authSource=admin&directConnection=true",
  },
  portfolioApi: {
    url: process.env.TREDOPS_BROKER || process.env.PORTFOLIO_API_URL || "http://localhost:3010",
  },
  integrationApi: {
    url: process.env.AUTH_INTEGRATION || "http://localhost:4020",
  },
  jwt: {
    secret: process.env.AUTH_JWT_SECRET || "",
    expiresIn: process.env.JWT_EXPIRES_IN || "1h",
  },
  accessToken: {
    encryptionSecret: process.env.ACCESS_TOKEN_ENCRYPTION_SECRET || "test-encryption-secret-dev",
  },
};

export default config;
