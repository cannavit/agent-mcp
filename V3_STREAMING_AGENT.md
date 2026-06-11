# V3 — Streaming Agent Improvements

## Objetivo
Evolucionar el agente para soportar streaming de reasoning, parámetros avanzados por modelo, y mejor experiencia en tiempo real.

---

## ✅ Completado

### 1. reasoning_effort en payload LLM
- **Archivos**: `src/agent/chat.ts`, `src/agent/runner.ts`, `src/agent/utils/getProviderModel.ts`
- **Endpoints**: `POST /v1/agent/chat`, `POST /v1/agent/chat/playground`
- **Descripción**: Se acepta `reasoningEffort` ("low" | "medium" | "high") desde body (playground) y ChatSetting (agent chat). Se envía como `reasoning_effort` en el payload al LLM.
- **PR**: —

### 2. reasoning_content en streaming ✅
- **Archivos**: `src/agent/chat.ts`
- **Endpoints**: `POST /v1/agent/chat`, `POST /v1/agent/chat/playground`
- **Descripción**: Captura `delta.reasoning_content` (DeepSeek) o `delta.reasoning` (Kimi/Qwen-thinking) en las 3 rutas de streaming y las envía al cliente como evento SSE `{"type":"reasoning","data":"..."}`.
- **Cambios**: 3 ediciones en `chat.ts` (handleStream L352, playground-MCP L704, playground-nonMCP L836)

---

## 🔜 Pendientes

### 3. top_p en body + ChatSetting
- **Archivos**: `src/agent/utils/getProviderModel.ts`, `src/agent/chat.ts`, `src/agent/runner.ts`
- **Descripción**: Aceptar `topP` desde body (playground) y ChatSetting (agent chat). Enviar como `top_p` en payload LLM.
- **Estimación**: ~15 min

### 4. response_format para non-tool flows
- **Archivos**: `src/agent/chat.ts`
- **Descripción**: Cuando no hay herramientas (MCP tools = 0), enviar `response_format: { type: "json_object" }` para forzar JSON válido en respuestas estructuradas.
- **Estimación**: ~15 min

### 5. reasoning_content en non-streaming
- **Archivos**: `src/agent/chat.ts`
- **Descripción**: Capturar `message.reasoning_content` en respuestas no-streaming e incluirlo en la respuesta JSON.
- **Estimación**: ~10 min

### 6. Model metadata como driver de parámetros
- **Archivos**: `src/agent/utils/modelsDb.ts`, `src/agent/chat.ts`
- **Descripción**: Consultar `supported_parameters` del models DB por modelo para decidir qué parámetros enviar, evitando errores 400 por parámetros no soportados.
- **Estimación**: ~30 min

### 7. Cache de modelos por proveedor
- **Archivos**: `src/agent/utils/modelsDb.ts`
- **Descripción**: Actualmente el models DB entero se cachea 5 min. Cachear metadata por modelo individual para reducir memoria.
- **Estimación**: ~10 min

---

## Streaming Paths en chat.ts

| Path | Líneas | Endpoint | Descripción |
|------|--------|----------|-------------|
| handleStream | 295–439 | `POST /v1/agent/chat` | Streaming con MCP tools (multi-turn) |
| playground MCP | 660–791 | `POST /v1/agent/chat/playground` | Streaming con MCP tools + server-side cycle intercept |
| playground non-MCP | 796–848 | `POST /v1/agent/chat/playground` | Streaming directo sin MCP tools |
