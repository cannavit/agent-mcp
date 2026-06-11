# Agent Prompts & Tasks API

Endpoints para gestionar prompts personalizados y tareas programadas del agente.

## Authorization

Todos los endpoints requieren header `Authorization: Bearer <JWT>` con un JWT válido.

---

## Playground Chat

### POST `/v1/agent/chat/playground`

Endpoint de pruebas directo al LLM. **Sin base de datos, sin MCP tools, sin portfolio.** Ideal para probar prompts, modelos y configuraciones haciendo ping-pong con el history.

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|-------|------|-----------|-------------|
| `prompt` | string | sí | Mensaje del usuario |
| `systemPrompt` | string | sí | Texto completo del system prompt |
| `integrationId` | string | sí | ID de integración para obtener API key y provider desde Integration API |
| `portfolioId` | string | no | Portfolio ID para ejecución de MCP tools. Si se envía, carga tools y ejecuta tool calls en loop (máx 5 turns) |
| `model` | string | no | Modelo LLM (default: `minimax/minimax-m2.5`) |
| `temperature` | number | no | Temperature 0-1 (default: 0.7) |
| `history` | array | no | Mensajes previos `[{role, content, _id, timestamp}]` |
| `stream` | boolean | no | SSE streaming (default: false) |
| `maxTokens` | integer | no | Max tokens (default: 8192) |

**Query parameters:**

| Param | Requerido | Descripción |
|-------|-----------|-------------|
| `mode` | no | Agent mode: `plan` (solo análisis, sin trades), `trading` (ejecución completa), o `autonomous-execution` (gestión autónoma del portfolio) |

```bash
curl -X POST 'http://localhost:5010/v1/agent/chat/playground' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{
    "prompt": "que puedes hacer?",
    "systemPrompt": "Eres un asistente util.",
    "integrationId": "6a0d8bcd17080e3c1a7e79ee",
    "model": "minimax/minimax-m2.5",
    "temperature": 0.7,
    "history": [
      {"role": "user", "content": "hola", "_id": "1", "timestamp": "2026-05-25T18:44:36.681Z"},
      {"role": "assistant", "content": "Hola!", "_id": "2", "timestamp": "2026-05-25T18:44:36.681Z"}
    ]
  }'
```

**Response (no-stream, sin portfolioId):**
```json
{
  "success": true,
  "data": {
    "response": "Puedo ayudarte con...",
    "history": [...],
    "model": "minimax/minimax-m2.5",
    "cost": {
      "tokenInput": 150,
      "tokenOutput": 42,
      "costInput": 0.0000495,
      "costOutput": 0.0000554,
      "costTotal": 0.0001049
    }
  }
}
```

**Response (no-stream, con portfolioId):** igual pero incluye `toolResults` y `turns`:
```json
{
  "success": true,
  "data": {
    "response": "He consultado tu portfolio...",
    "history": [...],
    "model": "minimax/minimax-m2.5",
    "cost": {
      "tokenInput": 150,
      "tokenOutput": 42,
      "costInput": 0.0000495,
      "costOutput": 0.0000554,
      "costTotal": 0.0001049
    },
    "toolResults": [
      { "name": "get_portfolio_summary", "args": {}, "result": { "totalValue": 100000 } }
    ],
    "turns": 1
  }
}
```

**Response (stream):** SSE con chunks del LLM, y al final un evento `type: complete`:
```
data: {"choices":[{"delta":{"content":"Puedo"}}]}
data: {"choices":[{"delta":{"content":" ayudarte"}}]}
data: {"type":"complete","data":{"response":"Puedo ayudarte...","history":[...],"model":"minimax/minimax-m2.5","cost":{"tokenInput":150,"tokenOutput":42,"costInput":0.0000495,"costOutput":0.0000554,"costTotal":0.0001049}}}
data: [DONE]
```

El campo `cost` incluye:
- `tokenInput` / `tokenOutput` — tokens consumidos (extraídos del response del LLM)
- `costInput` / `costOutput` — costo en USD según pricing del modelo en `models.dev/api.json`
- `costTotal` — suma de costInput + costOutput

---

## Prompt CRUD

---

## Prompt CRUD

### GET `/v1/agent/prompts`

Lista todos los prompts disponibles: los **built-in** (genéricos del sistema) más los **custom** (creados por el usuario).

Los built-in se definen en `src/prompts/index.ts` y son:

| Nombre | Descripción | Temperature |
|--------|-------------|-------------|
| `generic` | Autonomous and decisive portfolio manager. Best for full delegation. | 0.55 |
| `portfolio-analyzer` | Deep portfolio analysis expert with strong focus on risk. | 0.5 |
| `technical-analysis-expert` | Rigorous technical analyst specialized in trading setups. | 0.6 |
| `signal-analysis` | Strict signal validator with technical + news analysis. | 0.5 |
| `portfolio-manager` | Highly autonomous portfolio manager (recommended when giving full control). | 0.5 |

Si el usuario crea un prompt custom con el mismo nombre que uno built-in, el custom **reemplaza** al built-in en el listado.

```bash
curl 'http://localhost:5010/v1/agent/prompts' \
  -H 'Authorization: Bearer <JWT>'
```

**Response:**
```json
{
  "success": true,
  "data": [
    { "_id": "000000000000000000000001", "name": "generic", "description": "Autonomous and decisive portfolio manager..." },
    { "_id": "000000000000000000000002", "name": "portfolio-analyzer", "description": "Deep portfolio analysis expert..." },
    { "_id": "664f1a2b3c4d5e6f7a8b9c0d", "name": "mi-prompt-personalizado", "description": "Mi prompt de análisis personalizado" }
  ]
}
```

Los built-in prompts tienen IDs fijos preasignados; los custom prompts devuelven su `_id` real de MongoDB.

---

### GET `/v1/agent/prompt`

Obtiene los detalles completos de un prompt específico (built-in o custom) por su ID.

**Query Parameters:**
| Param | Requerido | Descripción |
|-------|-----------|-------------|
| `promptId` | sí | ObjectId del prompt. Para built-ins usar IDs fijos (`000000000000000000000001` a `000000000000000000000005`) |

**Built-in IDs:**
| ID | Prompt |
|----|--------|
| `000000000000000000000001` | `generic` |
| `000000000000000000000002` | `portfolio-analyzer` |
| `000000000000000000000003` | `technical-analysis-expert` |
| `000000000000000000000004` | `signal-analysis` |
| `000000000000000000000005` | `portfolio-manager` |

```bash
curl 'http://localhost:5010/v1/agent/prompt?promptId=000000000000000000000001' \
  -H 'Authorization: Bearer <JWT>'
```

**Response (built-in):**
```json
{
  "success": true,
  "data": {
    "_id": "000000000000000000000001",
    "name": "generic",
    "description": "Autonomous and decisive portfolio manager. Best for full delegation.",
    "content": "You are a highly competent, decisive Investment Analyst...",
    "temperature": 0.55
  }
}
```

**Response (custom de BD):**
```json
{
  "success": true,
  "data": {
    "_id": "664f1a2b3c4d5e6f7a8b9c0d",
    "ownerId": "usr_123",
    "name": "mi-analyzer",
    "description": "Mi analista personalizado",
    "content": "Eres un analista experto...",
    "temperature": 0.5,
    "createdAt": "2026-05-24T12:00:00.000Z",
    "updatedAt": "2026-05-24T12:00:00.000Z"
  }
}
```

**Errores:**
- `400` — Falta `promptId` query parameter
- `404` — No se encontró el prompt con ese ID

---

---

### POST `/v1/agent/prompts`

Crea un prompt personalizado. El nombre debe ser único por usuario (si ya existe un prompt con ese nombre, devuelve error 400).

**Request body:**
| Campo | Tipo | Requerido | Descripción |
|-------|------|-----------|-------------|
| `name` | string | sí | Nombre único para identificar el prompt |
| `content` | string | sí | Contenido del system prompt. Soporta `{{portfolioId}}` y `{{tradeDate}}` como variables interpolables |
| `description` | string | no | Descripción corta |
| `temperature` | number | no | Temperature del LLM (0-1, default: 0.7) |

```bash
curl -X POST 'http://localhost:5010/v1/agent/prompts' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "mi-analyzer",
    "content": "Eres un analista experto. Analiza el portfolio {{portfolioId}} en detalle.",
    "description": "Mi analista personalizado",
    "temperature": 0.5
  }'
```

**Response (201):**
```json
{
  "success": true,
  "data": {
    "_id": "664f1a2b3c4d5e6f7a8b9c0d",
    "ownerId": "usr_123",
    "name": "mi-analyzer",
    "description": "Mi analista personalizado",
    "content": "Eres un analista experto. Analiza el portfolio {{portfolioId}} en detalle.",
    "temperature": 0.5,
    "createdAt": "2026-05-24T12:00:00.000Z",
    "updatedAt": "2026-05-24T12:00:00.000Z"
  }
}
```

**Errores:**
- `400` — `name` y `content` son requeridos
- `400` — El nombre ya existe para este usuario

---

### PUT `/v1/agent/prompts/{id}`

Actualiza un prompt personalizado existente. Solo se envían los campos a modificar.

```bash
curl -X PUT 'http://localhost:5010/v1/agent/prompts/664f1a2b3c4d5e6f7a8b9c0d' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{
    "content": "Nueva versión del prompt...",
    "temperature": 0.6
  }'
```

**Response:**
```json
{
  "success": true,
  "data": { "...actualizado..." }
}
```

**Errores:**
- `404` — Prompt no encontrado
- `400` — Error de validación

---

### DELETE `/v1/agent/prompts/{id}`

Elimina un prompt personalizado.

```bash
curl -X DELETE 'http://localhost:5010/v1/agent/prompts/664f1a2b3c4d5e6f7a8b9c0d' \
  -H 'Authorization: Bearer <JWT>'
```

**Response:**
```json
{ "success": true }
```

**Errores:**
- `404` — Prompt no encontrado

---

## Task CRUD

Las tareas programadas ejecutan un prompt de forma automática según un scheduler (cron o interval). Cada tarea referencia un `promptId` existente.

### GET `/v1/agent/tasks`

Lista todas las tareas programadas del usuario, ordenadas por fecha de creación descendente.

```bash
curl 'http://localhost:5010/v1/agent/tasks' \
  -H 'Authorization: Bearer <JWT>'
```

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "_id": "664f1a2b3c4d5e6f7a8b9c0e",
      "ownerId": "usr_123",
      "promptId": "664f1a2b3c4d5e6f7a8b9c0d",
      "portfolioId": "6a086c0d56ba99b7b652e913",
      "description": "Análisis diario del portfolio",
      "scheduler": { "type": "cron", "expression": "0 */6 * * *" },
      "enabled": true,
      "lastRunAt": "2026-05-24T06:00:00.000Z",
      "nextRunAt": "2026-05-24T12:00:00.000Z",
      "createdAt": "2026-05-23T08:00:00.000Z",
      "updatedAt": "2026-05-24T06:00:00.000Z"
    }
  ]
}
```

---

### POST `/v1/agent/tasks`

Crea una tarea programada. Valida que el `promptId` exista y pertenezca al usuario.

**Request body:**
| Campo | Tipo | Requerido | Descripción |
|-------|------|-----------|-------------|
| `promptId` | string (ObjectId) | sí | ID del prompt a ejecutar |
| `portfolioId` | string | sí | Portfolio sobre el que ejecutar el análisis |
| `description` | string | no | Descripción de la tarea |
| `scheduler` | object | sí | Configuración de ejecución (`type` + `expression`) |

**scheduler.type:**
- `"interval"` — Ejecución cada N milisegundos. `expression` es el número de ms.
- `"cron"` — Ejecución basada en expresión cron simplificada. `expression` sigue formato `minuto hora * * *` (ej: `"0 */6 * * *"` cada 6 horas).

```bash
curl -X POST 'http://localhost:5010/v1/agent/tasks' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{
    "promptId": "664f1a2b3c4d5e6f7a8b9c0d",
    "portfolioId": "6a086c0d56ba99b7b652e913",
    "description": "Análisis cada 6 horas",
    "scheduler": {
      "type": "cron",
      "expression": "0 */6 * * *"
    }
  }'
```

También soporta intervalos:

```bash
curl -X POST 'http://localhost:5010/v1/agent/tasks' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{
    "promptId": "664f1a2b3c4d5e6f7a8b9c0d",
    "portfolioId": "6a086c0d56ba99b7b652e913",
    "description": "Análisis cada 30 minutos",
    "scheduler": {
      "type": "interval",
      "expression": "1800000"
    }
  }'
```

**Response (201):**
```json
{
  "success": true,
  "data": { "...la tarea creada..." }
}
```

**Errores:**
- `400` — `promptId`, `portfolioId` y `scheduler` son requeridos
- `400` — El prompt no existe o no pertenece al usuario

---

### PUT `/v1/agent/tasks/{id}`

Actualiza una tarea existente. Campos modificables: `promptId`, `portfolioId`, `description`, `scheduler`, `enabled`.

```bash
curl -X PUT 'http://localhost:5010/v1/agent/tasks/664f1a2b3c4d5e6f7a8b9c0e' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{
    "enabled": false,
    "description": "Tarea desactivada temporalmente"
  }'
```

**Response:**
```json
{
  "success": true,
  "data": { "...la tarea actualizada..." }
}
```

**Errores:**
- `404` — Tarea no encontrada
- `400` — Error de validación (ej: promptId no existe)

---

### DELETE `/v1/agent/tasks/{id}`

Elimina una tarea programada.

```bash
curl -X DELETE 'http://localhost:5010/v1/agent/tasks/664f1a2b3c4d5e6f7a8b9c0e' \
  -H 'Authorization: Bearer <JWT>'
```

**Response:**
```json
{ "success": true }
```

**Errores:**
- `404` — Tarea no encontrada

---

### POST `/v1/agent/tasks/{id}/run`

Ejecuta una tarea manualmente (fuera de su schedule). Busca el prompt asociado, reemplaza `{{portfolioId}}` y lanza `runAgentCycle()`.

```bash
curl -X POST 'http://localhost:5010/v1/agent/tasks/664f1a2b3c4d5e6f7a8b9c0e/run' \
  -H 'Authorization: Bearer <JWT>'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "contentLength": 4523,
    "turnCount": 3
  }
}
```

- `contentLength` — Caracteres generados por el LLM en la respuesta final
- `turnCount` — Número de ciclos herramienta→LLM ejecutados (max 5)

**Errores:**
- `404` — Tarea no encontrada
- `404` — Prompt asociado no encontrado
- `500` — Error del LLM, API de integración, o error interno

---

## Scheduler Automático

El sistema ejecuta un scheduler en segundo plano que:

- Revisa cada **60 segundos** las tareas habilitadas cuyo `nextRunAt <= ahora`
- Ejecuta cada tarea vía `runAgentCycle()` (mismo flujo que `POST /tasks/{id}/run`)
- Actualiza `lastRunAt` y `nextRunAt` al finalizar
- Si un prompt asociado se elimina, la tarea se deshabilita automáticamente (`enabled: false`)
- El scheduler arranca automáticamente al crear la primera tarea (`POST /tasks`)

---

## Integración con Chat

Los prompts (built-in o custom) se usan también via `POST /v1/agent/chat` con el parámetro `prompt=<nombre>`. El sistema resuelve primero como built-in; si no existe, busca en custom prompts del usuario. Soporta interpolación de variables `{{portfolioId}}` y `{{tradeDate}}`.

Ver documentación completa del chat en [`AGENT_API.md`](./AGENT_API.md).

---

## Errores Comunes

| Status | Significado |
|--------|-------------|
| `400` | Parámetros requeridos faltantes o validación fallida |
| `401` | JWT faltante o inválido |
| `404` | Recurso no encontrado (prompt o tarea) |
| `500` | Error interno, error de LLM, o error de API de integración |

---

## Esquemas MongoDB

**Collection `AgentPrompts`:**
| Campo | Tipo | Descripción |
|-------|------|-------------|
| `ownerId` | string | ID del usuario propietario (indexado) |
| `name` | string | Nombre único por usuario |
| `description` | string | Descripción corta |
| `content` | string | Contenido del system prompt |
| `temperature` | number | Temperature del LLM (default: 0.7) |
| Unique index: `{ ownerId: 1, name: 1 }` |

**Collection `AgentTasks`:**
| Campo | Tipo | Descripción |
|-------|------|-------------|
| `ownerId` | string | ID del usuario propietario (indexado) |
| `promptId` | ObjectId | Ref a `AgentPrompts` |
| `portfolioId` | string | Portfolio a analizar |
| `description` | string | Descripción de la tarea |
| `scheduler.type` | string | `"cron"` o `"interval"` |
| `scheduler.expression` | string | Expresión cron o ms |
| `enabled` | boolean | Si la tarea está activa |
| `lastRunAt` | Date | Última ejecución |
| `nextRunAt` | Date | Próxima ejecución programada |
