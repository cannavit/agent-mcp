# Agent Chat API

Endpoints for AI-powered portfolio analysis and trading assistance.

## Authorization

All endpoints require `Authorization: Bearer <JWT>` header with a valid user JWT.

---

## POST `/v1/agent/chat`

Send a message to the agent. The agent loads memory, calls the LLM with the selected prompt, executes MCP tools (if needed), and returns the analysis.

### Query Parameters

| Param | Required | Default | Description |
|-------|----------|---------|-------------|
| `portfolioId` | yes | — | Portfolio ID for memory, provider config, and tool context |
| `prompt` | yes | — | Prompt template name (see Swagger `/api-docs` for available prompts) |
| `stream` | no | `false` | Enable SSE streaming response (`true` / `false`) |
| `historyMessages` | no | `10` | Max memory messages to keep per portfolio |
| `model` | no | — | Override the LLM model from integration config (e.g. `minimax/minimax-m2.5`) |
| `includeChatResponse` | no | `true` | Set to `false` to save the chat and return only `{ success: true }` without the LLM response |
| `mode` | no | — | Agent mode: `plan` (analysis only, no trades), `trading` (full execution allowed), or `autonomous-execution` (fully autonomous portfolio management) |

### Request Body

```json
{
  "message": "Your question or analysis request"
}
```

### Example (non-streaming)

```bash
curl -X POST 'http://localhost:5010/v1/agent/chat?portfolioId=PORTFOLIO_ID&prompt=portfolio-analyzer&stream=false' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{"message": "analiza mi porfolio"}'
```

### Example (streaming)

```bash
curl -N -X POST 'http://localhost:5010/v1/agent/chat?portfolioId=PORTFOLIO_ID&prompt=portfolio-analyzer&stream=true' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{"message": "analiza mi porfolio"}'
```

### Example (model override)

```bash
curl -X POST 'http://localhost:5010/v1/agent/chat?portfolioId=PORTFOLIO_ID&prompt=signal-analysis&model=minimax/minimax-m2.5' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{"message": "revisa las señales"}'
```

### Example (fire-and-forget, no response body)

```bash
curl -X POST 'http://localhost:5010/v1/agent/chat?portfolioId=PORTFOLIO_ID&prompt=portfolio-analyzer&includeChatResponse=false' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{"message": "analiza mi porfolio"}'
# Response: { "success": true }
```

### Response (non-streaming)

```json
{
  "success": true,
  "data": {
    "message": "# Full analysis text from the LLM...",
    "model": "minimax/minimax-m2.5"
  }
}
```

### Response (streaming)

SSE format. Los chunks de texto del LLM se streamean en tiempo real:

```
data: {"choices":[{"delta":{"content":"# An"}}]}
data: {"choices":[{"delta":{"content":"álisis"}}]}
data: {"choices":[{"delta":{"content":" Completo"}}]}
```

Si el modelo necesita ejecutar herramientas:

```
data: {"choices":[{"delta":{"content":"Analizando..."}}]}
data: {"type":"status","message":"Ejecutando 2 herramienta(s)..."}
data: {"choices":[{"delta":{"content":"## Resultados"}}]}
data: {"choices":[{"delta":{"content":"\n\nEl portafolio..."}}]}
```

La respuesta termina con:

```
data: [DONE]
```


Los XML de tool calls (`<minimax:tool_call>`) se filtran automáticamente y no llegan al cliente.

### Error Responses

| Status | Meaning |
|--------|---------|
| `400` | Missing required params (`portfolioId`, `prompt`, `message`) |
| `401` | Missing or invalid JWT |
| `500` | LLM error, integration API error, or internal failure |

---

## GET `/v1/agent/chat`

Retrieve the full message history for a portfolio from AgentMemory.

### Query Parameters

| Param | Required | Description |
|-------|----------|-------------|
| `portfolioId` | yes | Portfolio ID to retrieve chat history for |

### Example

```bash
curl 'http://localhost:5010/v1/agent/chat?portfolioId=PORTFOLIO_ID' \
  -H 'Authorization: Bearer <JWT>'
```

### Response

```json
{
  "success": true,
  "data": {
    "portfolioId": "6a086c0d56ba99b7b652e913",
    "messages": [
      {
        "_id": "664f1a2b3c4d5e6f7a8b9c0d",
        "role": "user",
        "content": "analiza mi porfolio",
        "timestamp": "2026-05-24T07:48:27.000Z"
      },
      {
        "_id": "664f1a2b3c4d5e6f7a8b9c0e",
        "role": "assistant",
        "content": "# 📊 ANÁLISIS...",
        "timestamp": "2026-05-24T07:48:28.000Z"
      }
    ],
    "createdAt": "2026-05-23T08:29:40.777Z",
    "updatedAt": "2026-05-24T07:48:30.000Z"
  }
}
```

If no history exists:

```json
{
  "success": true,
  "data": {
    "portfolioId": "6a03736961edd6a2362d0f97",
    "messages": []
  }
}
```

---

## LLM Provider Configuration

Each portfolio must have an **AI integration (chat-setting)** configured. This is managed externally via the Integration API:

```
GET /api/integration/v1/chat-setting?portfolioId=PORTFOLIO_ID
```

The chat-setting provides:
- `provider` — e.g. `aimodels-openrouter`
- `config.SECRET_API_KEY` — API key for the LLM provider
- `model` — e.g. `minimax/minimax-m2.5:free` (`:free` suffix is auto-stripped for better rate limits)
- `temperature`, `maxTokens` — LLM parameters

If a portfolio has no chat-setting, the API returns:

```json
{
  "error": "Internal Error",
  "message": "No AI integration configured for portfolio \"...\". Configure a chat-setting (AI provider + API key) in the integration API first, or use a portfolio that has one."
}
```

### Provider Base URLs

Provider base URLs are resolved dynamically from `https://models.dev/api.json` (cached in memory per server run). Fallback: `https://openrouter.ai/api/v1`.

---

## Tool Execution

When the LLM returns tool calls (OpenAI `tool_calls` or MiniMax `<minimax:tool_call>` XML), the API automatically:
1. Parses the tool calls
2. Executes them via the MCP tool registry (passing the JWT for auth)
3. Sends results back to the LLM for the final response
4. Repeats until no more tool calls (max 5 turns)

Available tools include: `getPortfolioContext`, `getOrders`, `getMarketData`, `getSignalPool`, `markSignalUser`, `openOrder`, `runMonitoring`, `forceCloseOrder`, and more.

---

## Memory

Messages are persisted per portfolio in MongoDB collection `AgentMemory` with:
- Auto-generated `_id` per message
- Configurable `maxEntries` (default: 10, oldest messages are trimmed)
- Tool messages (>500 chars) are truncated for LLM context
