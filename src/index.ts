#!/usr/bin/env node

import mongoose from "mongoose";
import { config } from "./config/index.js";
import { createMcpServer } from "./mcp/server.js";
import { createApp, createTransport, shutdownScheduler, startStdioServer } from "./mcp/transport.js";
import { seedAdminUser } from "./services/auth.service.js";
import { TradingModule } from "./modules/trading/index.js";
import { GitHubModule } from "./modules/github/index.js";
import { OutlineModule } from "./modules/outline/index.js";

process.on("uncaughtException", (err) => {
  console.error("[FATAL] Uncaught exception:", err);
});

process.on("unhandledRejection", (reason) => {
  console.error("[FATAL] Unhandled rejection:", reason);
});

async function connectDb() {
  try {
    await mongoose.connect(config.database.url, {
      serverSelectionTimeoutMS: 3000,
      connectTimeoutMS: 3000,
    });
    console.error("[DB] Connected to MongoDB");
  } catch (err) {
    console.error("[DB] MongoDB unavailable — continuing without database:", (err as Error)?.message);
  }
}

async function main() {
  await connectDb();

  try {
    await seedAdminUser();
  } catch (err) {
    console.error("[AUTH] Failed to seed admin user:", (err as Error)?.message);
  }

  const modules = [
    new TradingModule(),
    new GitHubModule(),
    new OutlineModule(),
  ];

  const server = createMcpServer(modules);

  if (config.transport === "http") {
    const transport = await createTransport();
    await server.connect(transport);
    const app = createApp(server, transport);
    const serverInstance = app.listen(config.port, config.host, () => {
      console.error(`MCP Server running on http://${config.host}:${config.port}`);
      console.error(`Modules registered: ${modules.map((m) => m.name).join(", ")}`);
    });

    const gracefulShutdown = async (signal: string) => {
      console.error(`\n[${signal}] Shutting down gracefully...`);
      serverInstance.close();
      await shutdownScheduler();
      await mongoose.disconnect();
      process.exit(0);
    };

    process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
    process.on("SIGINT", () => gracefulShutdown("SIGINT"));
  } else {
    await startStdioServer(server);
  }
}

main().catch((err) => {
  console.error("[FATAL] Server failed to start:", err);
  process.exit(1);
});
