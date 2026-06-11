#!/usr/bin/env node
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, "..");

const mode = process.env.INSPECT_MODE || "stdio";
const authToken = process.env.MCP_AUTH_TOKEN || "";

const env = {
  ...process.env,
  DANGEROUSLY_OMIT_AUTH: "true",
  ALLOWED_ORIGINS: "http://localhost:6274,http://127.0.0.1:6274,http://0.0.0.0:6274,http://localhost:5173,http://192.168.1.57:6274",
  CLIENT_PORT: "6274",
  SERVER_PORT: "6277",
  HOST: "0.0.0.0",
  TRANSPORT: "stdio",
};

const inspectorPath = resolve(projectRoot, "node_modules", ".bin", "mcp-inspector");

let args;
if (mode === "http") {
  if (authToken) {
    // CLI mode: --header solo funciona con --cli flag
    // Corre tools/list y termina (no es interactivo)
    args = [
      "--cli",
      "--transport", "http",
      "--server-url", "http://localhost:5010",
      "--header", `Authorization: Bearer ${authToken}`,
      "--method", "tools/list",
      "http://localhost:5010",
    ];
  } else {
    // Web UI mode: abre browser en http://localhost:6274
    // Si el server requiere auth, entrar en la UI:
    //   Custom Headers → Name: "Authorization" Value: "Bearer <token>"
    args = [
      "--transport", "http",
      "--server-url", "http://localhost:5010",
    ];
  }
} else {
  args = ["--", "tsx", "src/index.ts"];
}

console.error(`MCP Inspector (${mode} mode)`);
if (authToken) {
  console.error("   Auth: Bearer token (CLI mode, single command)");
  console.error("   Para UI interactiva: ejecutar sin MCP_AUTH_TOKEN y entrar headers en la UI");
} else {
  console.error("   UI:  http://localhost:${env.CLIENT_PORT}");
  console.error("   API: http://localhost:${env.SERVER_PORT}");
  console.error("   Nota: AUTH_SKIP_VERIFY=true en .env, no requiere auth");
}

const proc = spawn(inspectorPath, args, {
  env,
  stdio: "inherit",
  cwd: projectRoot,
});

proc.on("exit", (code) => {
  process.exit(code ?? 0);
});
