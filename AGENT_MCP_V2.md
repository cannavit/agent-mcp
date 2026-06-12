# AgentLLM MCP - Guía de Integración V2

## Índice

1. [Descripción General](#1-descripción-general)
2. [Modos de Conexión](#2-modos-de-conexión)
3. [Autenticación](#3-autenticación)
4. [Endpoints REST](#4-endpoints-rest)
5. [MCP Tools (JSON-RPC)](#5-mcp-tools-json-rpc)
6. [SDK Client (recomendado)](#6-sdk-client-recomendado)
7. [Formato OpenAI / LLM](#7-formato-openai--llm)
8. [Ejemplos por Caso de Uso](#8-ejemplos-por-caso-de-uso)
9. [Sub-Agentes](#9-sub-agentes)
10. [Referencia de Tools](#10-referencia-de-tools)
11. [Swagger UI](#11-swagger-ui)
12. [Running the Server](#12-running-the-server)

---

## 1. Descripción General

**AgentLLM MCP** es un servidor MCP (Model Context Protocol) que expone **20 herramientas** organizadas en 5 módulos:

| Módulo | Cantidad | Tools |
|---|---|---|
| **trading** | 7 | `getPortfolioContext`, `getOrders`, `getMarketData`, `getSignalPool`, `openOrder`, `closeOrder`, `getAgentLLMInfo` |
| **sequential-thinking** | 1 | `sequential_thinking` |
| **memory** | 9 | `create_entities`, `create_relations`, `add_observations`, `delete_entities`, `delete_observations`, `delete_relations`, `read_graph`, `search_nodes`, `open_nodes` |
| **fetch** | 1 | `fetch` |
| **time** | 2 | `get_current_time`, `convert_time` |

Además, expone una **capa MCP Standard** (`src/mcp-tools/`) con:

- **Registry central** de tools con handlers
- **Formato OpenAI** (`function calling`) para LLMs
- **Wrappers tipados** con `MCPTool`, `MCPToolDefinition`
- **Tool categories** para UI (Portfolio, Market, Signals, Trading)
- **Agent config** para sub-agentes

---

## 2. Modos de Conexión

### 2.1 HTTP Streaming (recomendado para backend)

El servidor escucha en `http://localhost:5010`.

```typescript
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const client = new Client(
  { name: "my-agent", version: "1.0.0" },
  { capabilities: {} },
);

const transport = new StreamableHTTPClientTransport({
  url: new URL("http://localhost:5010/"),
  headers: {
    Authorization: `Bearer ${process.env.AUTH_SERVICES_SECRET}`,
  },
});

await client.connect(transport);
const { tools } = await client.listTools();
await client.close();
```

### 2.2 Stdio (para desarrollo local)

```typescript
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: "node",
  args: ["dist/index.js"],
  env: { ...process.env, TRANSPORT: "stdio" },
});

await client.connect(transport);
```

---

## 3. Autenticación

### 3.1 Service-to-Service (X-SERVICE-SECRET)

Token JWT pre-firmado, **sin expiración**. Se pasa en header:

```bash
curl -H "X-SERVICE-SECRET: <token>" http://localhost:5010/tools
```

Generar token:

```bash
node scripts/generate-token.js
```

O manualmente:

```typescript
import jwt from "jsonwebtoken";

const token = jwt.sign(
  { sub: "service", email: "service@internal", role: "service" },
  process.env.AUTH_JWT_SECRET!,
  { noTimestamp: true }, // sin expiración
);
```

### 3.2 Bearer Token (Authorization: Bearer)

Para actuar en nombre de un usuario:

```bash
curl -H "Authorization: Bearer <jwt>" http://localhost:5010/tools
```

---

## 4. Endpoints REST

| Método | Endpoint | Auth | Descripción |
|--------|----------|------|-------------|
| `GET` | `/health` | No | Health check |
| `GET` | `/tools` | Sí | Lista todas las tools con su inputSchema |
| `GET` | `/api-docs/` | No | Swagger UI |
| `POST` | `/` | Sí | MCP JSON-RPC (initialize, tools/list, tools/call) |
| `GET` | `/` | Sí | MCP SSE (streaming, requiere session ID) |
| `DELETE` | `/` | Sí | Cerrar sesión MCP |

### Health Check

```bash
curl http://localhost:5010/health
# {"status":"ok","timestamp":"...","transport":"http"}
```

### Listar Tools (REST)

```bash
curl http://localhost:5010/tools \
  -H "X-SERVICE-SECRET: <token>"
# {"tools": [{"name":"getPortfolioContext","inputSchema":{...}},...]}
```

Respuesta simplificada (sin session ID necesario):

```json
{
  "tools": [
    { "name": "getPortfolioContext", "description": "...", "inputSchema": { "type": "object", "properties": {...}, "required": [...] } },
    { "name": "getOrders", "description": "...", "inputSchema": { ... } },
    ...
  ]
}
```

---

## 5. MCP Tools (JSON-RPC)

Flujo completo de comunicación:

### 5.1 Inicializar sesión

```bash
curl -X POST http://localhost:5010/ \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "X-SERVICE-SECRET: <token>" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2024-11-05",
      "capabilities": {},
      "clientInfo": { "name": "test", "version": "1.0.0" }
    }
  }'
```

**Respuesta:** Server-Sent Events con session ID en header `mcp-session-id: xxx`

### 5.2 Listar tools

```bash
curl -X POST http://localhost:5010/ \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "X-SERVICE-SECRET: <token>" \
  -H "mcp-session-id: <session_id>" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/list",
    "params": {}
  }'
```

### 5.3 Llamar una tool

```bash
curl -X POST http://localhost:5010/ \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "X-SERVICE-SECRET: <token>" \
  -H "mcp-session-id: <session_id>" \
  -d '{
    "jsonrpc": "2.0",
    "id": 3,
    "method": "tools/call",
    "params": {
      "name": "getPortfolioContext",
      "arguments": {
        "portfolioId": "port_001",
        "tradDate": "2026-05-20"
      }
    }
  }'
```

### 5.4 Cerrar sesión

```bash
curl -X DELETE http://localhost:5010/ \
  -H "X-SERVICE-SECRET: <token>" \
  -H "mcp-session-id: <session_id>"
```

---

## 6. SDK Client (recomendado)

El SDK de MCP maneja sesiones automáticamente:

```typescript
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

class McpService {
  private client: Client | null = null;
  private transport: StreamableHTTPClientTransport | null = null;

  async init() {
    this.client = new Client(
      { name: "backend", version: "1.0.0" },
      { capabilities: {} },
    );
    this.transport = new StreamableHTTPClientTransport({
      url: new URL(process.env.MCP_URL!),
      headers: { Authorization: `Bearer ${process.env.MCP_TOKEN}` },
    });
    await this.client.connect(this.transport);
  }

  async listTools() {
    if (!this.client) throw new Error("Not initialized");
    return this.client.listTools();
  }

  async callTool(name: string, args: Record<string, unknown>) {
    if (!this.client) throw new Error("Not initialized");
    const result = await this.client.callTool({ name, arguments: args });
    return result;
  }

  async close() {
    await this.client?.close();
  }
}

export const mcp = new McpService();
```

### MCP Standard Wrappers (sin SDK)

Usando el registry de `mcp-tools`:

```typescript
import {
  getAllToolDefinitions,
  executeMCPTool,
  mcpToolRegistry,
  getToolsAsOpenAIFormat,
} from "./mcp-tools/index.js";

// Obtener definiciones
const defs = getAllToolDefinitions();
console.log(defs.map(d => d.name));

// Ejecutar tool directamente
const result = await executeMCPTool("getPortfolioContext", {
  portfolioId: "port_001",
  tradDate: "2026-05-20",
}, { portfolioId: "port_001" });

// Convertir a formato OpenAI para LLM
const openaiTools = getToolsAsOpenAIFormat();
```

---

## 7. Formato OpenAI / LLM

```typescript
import { getToolsAsOpenAIFormat } from "./mcp-tools/index.js";

const tools = getToolsAsOpenAIFormat();
// [
//   { type: "function", function: { name: "getPortfolioContext", description: "...", parameters: {...} } },
//   ...
// ]

// Usar con OpenRouter / OpenAI
const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
  },
  body: JSON.stringify({
    model: "openai/gpt-4o-mini",
    messages: [{ role: "user", content: "¿Cómo está mi portafolio?" }],
    tools,
    tool_choice: "auto",
  }),
});
```

---

## 8. Ejemplos por Caso de Uso

### 8.1 Consultar portafolio

```bash
curl -X POST http://localhost:5010/ \
  -H "X-SERVICE-SECRET: <token>" \
  -H "mcp-session-id: <sid>" \
  -d '{
    "jsonrpc": "2.0", "id": 1,
    "method": "tools/call",
    "params": {
      "name": "getPortfolioContext",
      "arguments": { "portfolioId": "port_001", "tradDate": "2026-05-20" }
    }
  }'
```

### 8.2 Obtener señales de trading

```bash
curl -X POST http://localhost:5010/ \
  -H "X-SERVICE-SECRET: <token>" \
  -H "mcp-session-id: <sid>" \
  -d '{
    "jsonrpc": "2.0", "id": 1,
    "method": "tools/call",
    "params": {
      "name": "getSignalPool",
      "arguments": { "tradeDate": "2026-05-20", "limit": 5 }
    }
  }'
```

### 8.3 Abrir posición

```bash
curl -X POST http://localhost:5010/ \
  -H "X-SERVICE-SECRET: <token>" \
  -H "mcp-session-id: <sid>" \
  -d '{
    "jsonrpc": "2.0", "id": 1,
    "method": "tools/call",
    "params": {
      "name": "openOrder",
      "arguments": { "orderId": "sig_123", "capital": 500 }
    }
  }'
```

### 8.4 Cerrar posición

```bash
curl -X POST http://localhost:5010/ \
  -H "X-SERVICE-SECRET: <token>" \
  -H "mcp-session-id: <sid>" \
  -d '{
    "jsonrpc": "2.0", "id": 1,
    "method": "tools/call",
    "params": {
      "name": "closeOrder",
      "arguments": { "portfolioId": "port_001", "symbol": "AAPL" }
    }
  }'
```

### 8.5 Datos de mercado

```bash
curl -X POST http://localhost:5010/ \
  -H "X-SERVICE-SECRET: <token>" \
  -H "mcp-session-id: <sid>" \
  -d '{
    "jsonrpc": "2.0", "id": 1,
    "method": "tools/call",
    "params": {
      "name": "getMarketData",
      "arguments": { "symbol": "AAPL", "tradeDate": "2026-05-20", "interval": "1Day" }
    }
  }'
```

---

## 9. Sub-Agentes

Definidos en `agent-config.ts`, orquestan flujos multi-agente:

```typescript
import { subAgentsRegistry, agentConfig } from "./mcp-tools/index.js";

console.log("Config:", agentConfig);
// { maxParallelSubAgents: 3, timeoutPerSubAgent: 30000, enableSubAgentFallback: true }

console.log("Sub-agentes:", Object.keys(subAgentsRegistry));
// ["OpenOrdersAnalyst", "InvestOpportunitiesResearcher", "CapitalAllocator"]
```

| Sub-Agente | Tools que usa | Propósito |
|------------|---------------|-----------|
| `OpenOrdersAnalyst` | PortfolioContext, Orders, MarketData | Analizar portafolio y posiciones |
| `InvestOpportunitiesResearcher` | Orders, MarketData, SignalPool | Identificar oportunidades |
| `CapitalAllocator` | PortfolioContext, Orders | Asignar capital |

---

## 10. Referencia de Tools

### Trading

| Tool | Parámetros | Descripción |
|------|------------|-------------|
| `getPortfolioContext` | `portfolioId` (req), `tradDate` (req) | Contexto completo del portafolio |
| `getOrders` | `portfolioId` (req), `tradeDate` (req), `orders` (opt), `symbol` (opt) | Órdenes del portafolio |
| `getMarketData` | `symbol` (req), `tradeDate` (req), `interval` (opt), `limitDay` (opt), `limitHour` (opt) | Datos de mercado |
| `getSignalPool` | `tradeDate` (opt), `stages` (opt), `marks` (opt), `limit` (opt), `page` (opt) | Señales de trading |
| `openOrder` | `portfolioId` (req), `orderId` (req), `capital` (opt) | Abrir posición |
| `closeOrder` | `portfolioId` (req), `symbol` (req) | Cerrar posición |
| `getAgentLLMInfo` | `topic` (opt) | Info de la plataforma |

### Sequential Thinking

| Tool | Parámetros | Descripción |
|------|------------|-------------|
| `sequential_thinking` | `thought` (req), `nextThoughtNeeded` (req), `thoughtNumber` (req), `totalThoughts` (req) | Razonamiento paso a paso |

### Memory

| Tool | Parámetros | Descripción |
|------|------------|-------------|
| `create_entities` | `entities` (req) | Crear entidades en el grafo |
| `create_relations` | `relations` (req) | Crear relaciones |
| `add_observations` | `observations` (req) | Agregar observaciones |
| `delete_entities` | `entityNames` (req) | Eliminar entidades |
| `delete_observations` | `deletions` (req) | Eliminar observaciones |
| `delete_relations` | `relations` (req) | Eliminar relaciones |
| `read_graph` | — | Leer grafo completo |
| `search_nodes` | `query` (req) | Buscar nodos |
| `open_nodes` | `names` (req) | Abrir nodos específicos |

### Fetch & Time

| Tool | Parámetros | Descripción |
|------|------------|-------------|
| `fetch` | `url` (req), `maxLength` (opt), `raw` (opt) | Obtener contenido web |
| `get_current_time` | `timezone` (req) | Hora actual en zona horaria |
| `convert_time` | `sourceTimezone` (req), `time` (req), `targetTimezone` (req) | Convertir entre zonas horarias |

---

## 11. Swagger UI

Disponible en `http://localhost:5010/api-docs/`

- Documentación interactiva de todos los endpoints
- Soporta **BearerAuth** y **X-SERVICE-SECRET**
- Persiste la autorización entre requests
- Ejemplos de requests pre-cargados

---

## 12. Running the Server

```bash
# Build
npm run build

# Producción (HTTP mode)
npm start

# Desarrollo
npm run dev

# Modo stdio (alternativo)
TRANSPORT=stdio npm run dev
```

### Variables de Entorno

```bash
# Server
PORT=5010
HOST=0.0.0.0
TRANSPORT=http

# Auth
AUTH_JWT_SECRET=tu-secret
AUTH_SERVICES_SECRET=tu-token

# Portfolio API
PORTFOLIO_API_URL=http://localhost:3010
```

### Scripts

```bash
# Generar token de servicio
node scripts/generate-token.js

# Test rápido (cliente stdio)
npx tsx test_quick.ts
```
