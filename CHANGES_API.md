# API Changes

## Unificación: `agentMemoryId` como referencia única

### Problema original

`POST /v1/chat-setting` y `POST /v1/agent/chat` creaban **dos documentos separados** en AgentMemory para un mismo chat:

| API | `playgroundId` / `memoryId` |
|-----|---------------------------|
| `POST /v1/chat-setting` | El que el frontend enviara en body (`playgroundId: "string"`) |
| `POST /v1/agent/chat` | Compuesto: `"{ownerId}_{mark}_{promptId}"` |

Esto duplicaba los datos y rompía la relación entre configuración e historial.

### Solución

`POST /v1/agent/chat` ahora acepta `agentMemoryId` (el `_id` de MongoDB del documento AgentMemory). Cuando se provee:

1. Carga el documento por `_id` y resuelve `promptId`, `ownerId`, `mark` desde allí
2. Usa el `_id` como `memoryId` en lugar del compuesto `"{ownerId}_{mark}_{promptId}"`
3. El historial se guarda en el **mismo** documento AgentMemory

`promptId`, `ownerId` y `mark` pueden pasarse igual en query/body como override.

---

## Cambios por archivo

### `src/memory/agentMemory.ts`

**Nuevas funciones** — operan por MongoDB `_id` en vez de `playgroundId`:

- `loadMemoryById(id)` → `findById(id).lean()` → devuelve `messages[]`
- `saveMemoryById(id, messages, maxEntries, meta)` → `findByIdAndUpdate(id, { $set: { messages, ... } })`

### `src/memory/index.ts`

Exporta `loadMemoryById` y `saveMemoryById`.

### `src/agent/chat.ts`

| Función | Cambio |
|---------|--------|
| `handleAgentChatPost` | Acepta `agentMemoryId` (query/body). Si está presente, carga el doc AgentMemory por `_id` y resuelve `promptId`, `ownerId`, `mark` desde allí. `memoryId` = `agentMemoryId` (el `_id`). |
| `handleChatPlayground` | `loadPlaygroundMemory` → `loadMemoryById`. `savePlaygroundMemory` → `saveMemoryById` (5 puntos: carga inicial + 4 paths de guardado). |
| `handleAgentChatGet` | Acepta `agentMemoryId` query param. Si se provee, carga mensajes por `_id`. Si no, mantiene el composite legacy. |

### `src/routes/integration.routes.ts`

**Todas las respuestas de chat-setting devuelven `id` en vez de `_id`**:

- `GET /v1/chat-settings` → `[{ id, playgroundId, name, mark, promptId }]`
- `GET /v1/chat-setting?id=...` → `{ id, playgroundId, messages, ... }`
- `POST /v1/chat-setting` → `{ id, playgroundId, ... }`
- `PUT /v1/chat-setting?id=...` → `{ id, ... }`

Nuevo helper `mapDoc`/`mapDocs` que transforma `_id` → `id`.

**GET/PUT/DELETE `/v1/chat-setting` ahora aceptan `?id=`** (AgentMemory `_id`) además de `integrationId` y `playgroundId`.

### `src/memory/agentMemory.ts` — `updateChatSettingById`

Ahora acepta y persiste `promptId` en el `$set`.

### `src/services/integration.service.ts`

`findByIdAndUpdate` usa `returnDocument: "after"` en vez de `new: true` (elimina deprecation warning).

---

## Flujo nuevo

```mermaid
sequenceDiagram
    Frontend->>API: POST /v1/chat-setting?ownerId=X&mark=chat
    Note over API: Crea doc AgentMemory con playgroundId + metadata
    API-->>Frontend: { id: "AGENTMEMORY_ID", playgroundId, name, ... }
    
    Frontend->>API: POST /v1/agent/chat?agentMemoryId=AGENTMEMORY_ID&stream=true
    Note over API: Carga doc por _id → promptId, ownerId, mark
    Note over API: Resuelve publish config desde promptId
    Note over API: Ejecuta LLM con historial del mismo doc
    Note over API: Guarda mensajes en el MISMO doc AgentMemory
    API-->>Frontend: { response, history, ... }
    
    Frontend->>API: GET /v1/chat-settings?ownerId=X
    API-->>Frontend: [{ id, playgroundId, name, mark, promptId }]
    
    Frontend->>API: GET /v1/chat-setting?id=AGENTMEMORY_ID
    API-->>Frontend: { id, playgroundId, messages, ... }
    
    Frontend->>API: PUT /v1/chat-setting?id=AGENTMEMORY_ID
    Note over API: Actualiza name, mark, promptId
    API-->>Frontend: { id, ...actualizado }
    
    Frontend->>API: DELETE /v1/chat-setting?id=AGENTMEMORY_ID
    API-->>Frontend: { success: true }
```
