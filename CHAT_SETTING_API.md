# Chat Setting API

API para gestionar configuraciones de chat. Los datos se almacenan en la colección `AgentMemory` de MongoDB.

## Endpoints

### `GET /v1/chat-settings`

Lista todos los chat settings para un usuario.

**Query Parameters**

| Parámetro | Tipo | Requerido | Descripción |
|-----------|------|-----------|-------------|
| `ownerId` | string | sí | ID del owner (usuario o task) |
| `mark` | string | no | Filtro opcional por tag (`agentTask`, `chat`). Si se omite, devuelve todos. |

**Ejemplo**

```bash
curl 'http://localhost:5010/v1/chat-settings?ownerId=6a2aa5945521c9ac43b29657&mark=chat'
```

**Response** `200`

```json
{
  "success": true,
  "data": [
    {
      "_id": "6a2bffd4651425646119f3b3",
      "playgroundId": "c5faf5d4196699a212697b74",
      "name": "testing",
      "mark": "chat",
      "promptId": null
    }
  ]
}
```

---

### `POST /v1/chat-setting`

Crea un nuevo chat setting y su entrada en `AgentMemory`.

**Query Parameters**

| Parámetro | Tipo | Requerido | Descripción |
|-----------|------|-----------|-------------|
| `ownerId` | string | sí | ID del owner |
| `mark` | string | no | Tag de la sesión (`agentTask`, `chat`) |

**Request Body**

```json
{
  "playgroundId": "mi-chat-unico-id",
  "name": "Mi Chat"
}
```

| Campo | Tipo | Requerido | Descripción |
|-------|------|-----------|-------------|
| `playgroundId` | string | sí | ID único para la sesión |
| `name` | string | no | Nombre descriptivo |
| `ownerId` | string | no | Alternativa a query param |
| `mark` | string | no | Alternativa a query param |

**Ejemplo**

```bash
curl -X POST 'http://localhost:5010/v1/chat-setting?ownerId=6a2aa5945521c9ac43b29657&mark=agentTask' \
  -H 'Content-Type: application/json' \
  -d '{
    "playgroundId": "6a2bcef119691357ae9957be",
    "name": "Analisis de Issues"
  }'
```

**Response** `201` — Retorna el documento completo de `AgentMemory` con su `_id`.

```json
{
  "success": true,
  "data": {
    "_id": "6a2bffd4651425646119f3b3",
    "playgroundId": "6a2bcef119691357ae9957be",
    "ownerId": "6a2aa5945521c9ac43b29657",
    "mark": "agentTask",
    "name": "Analisis de Issues",
    "messages": [],
    "maxEntries": 90,
    "createdAt": "2026-06-12T12:00:00.000Z",
    "updatedAt": "2026-06-12T12:00:00.000Z"
  }
}
```

---

### `GET /v1/chat-setting`

Obtiene un chat setting por su `_id` de AgentMemory, por `playgroundId`, o por `integrationId`.

**Query Parameters** (usar solo uno)

| Parámetro | Tipo | Requerido | Descripción |
|-----------|------|-----------|-------------|
| `id` | string | no | `_id` del documento en AgentMemory |
| `playgroundId` | string | no | Playground ID (AgentMemory key) |
| `integrationId` | string | no | ID de integración AI |

**Ejemplo — por _id de AgentMemory**

```bash
curl 'http://localhost:5010/v1/chat-setting?id=6a2bffd4651425646119f3b3'
```

**Response**

```json
{
  "success": true,
  "data": {
    "_id": "6a2bffd4651425646119f3b3",
    "playgroundId": "6a2bcef119691357ae9957be",
    "ownerId": "6a2aa5945521c9ac43b29657",
    "mark": "agentTask",
    "name": "Analisis de Issues",
    "messages": [
      { "role": "user", "content": "Hola", "timestamp": "2026-06-12T12:47:10.461Z" },
      { "role": "assistant", "content": "¿En qué puedo ayudarte?", "timestamp": "2026-06-12T12:47:16.200Z" }
    ],
    "maxEntries": 90,
    "createdAt": "2026-06-12T12:00:00.000Z",
    "updatedAt": "2026-06-12T12:47:16.200Z"
  }
}
```

---

### `PUT /v1/chat-setting`

Actualiza un chat setting por `_id` de AgentMemory, por `playgroundId`, o por `integrationId`.

**Query Parameters** (usar solo uno)

| Parámetro | Tipo | Requerido | Descripción |
|-----------|------|-----------|-------------|
| `id` | string | no | `_id` del documento en AgentMemory |
| `playgroundId` | string | no | Playground ID |
| `integrationId` | string | no | ID de integración AI |

**Ejemplo — por _id**

```bash
curl -X PUT 'http://localhost:5010/v1/chat-setting?id=6a2bffd4651425646119f3b3' \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "Nuevo nombre",
    "mark": "chat"
  }'
```

**Response** `200`

```json
{
  "success": true,
  "data": {
    "_id": "6a2bffd4651425646119f3b3",
    "playgroundId": "6a2bcef119691357ae9957be",
    "ownerId": "6a2aa5945521c9ac43b29657",
    "mark": "chat",
    "name": "Nuevo nombre",
    "messages": [],
    "maxEntries": 90,
    "createdAt": "2026-06-12T12:00:00.000Z",
    "updatedAt": "2026-06-12T12:50:00.000Z"
  }
}
```

---

### `DELETE /v1/chat-setting`

Elimina un chat setting por `_id` de AgentMemory, por `playgroundId`, o por `integrationId`.

**Query Parameters** (usar solo uno)

| Parámetro | Tipo | Requerido | Descripción |
|-----------|------|-----------|-------------|
| `id` | string | no | `_id` del documento en AgentMemory |
| `playgroundId` | string | no | Playground ID |
| `integrationId` | string | no | ID de integración AI |

**Ejemplo — por _id**

```bash
curl -X DELETE 'http://localhost:5010/v1/chat-setting?id=6a2bffd4651425646119f3b3'
```

**Response** `200`

```json
{
  "success": true
}
```

---

## Flujo típico

```mermaid
sequenceDiagram
    Frontend->>API: POST /v1/chat-setting?ownerId=X&mark=agentTask
    Note over API: Crea doc en AgentMemory, retorna _id
    API-->>Frontend: { _id, playgroundId, ownerId, mark, name }
    
    Frontend->>API: POST /v1/agent/chat?promptId=Y&mark=agentTask&ownerId=X
    Note over API: memoryId = "X_agentTask_Y"
    Note over API: Carga historial desde AgentMemory
    Note over API: Procesa con LLM + tools
    Note over API: Guarda historial actualizado
    API-->>Frontend: { response, history, ... }
    
    Frontend->>API: GET /v1/chat-settings?ownerId=X&mark=agentTask
    API-->>Frontend: [{ _id, playgroundId, name, mark }]
    
    Frontend->>API: GET /v1/chat-setting?id=AGENTMEMORY_ID
    API-->>Frontend: { _id, playgroundId, messages, ... }
    
    Frontend->>API: PUT /v1/chat-setting?id=AGENTMEMORY_ID
    Note over API: Actualiza name, mark
    API-->>Frontend: { _id, ...datos actualizados }
    
    Frontend->>API: DELETE /v1/chat-setting?id=AGENTMEMORY_ID
    API-->>Frontend: { success: true }
```
