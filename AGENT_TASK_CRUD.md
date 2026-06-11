# Agent Tasks CRUD API

Endpoints para gestionar tareas programadas del agente. Cada tarea ejecuta un prompt automáticamente según un schedule semanal.

---

## Authorization

Todos los endpoints requieren header `Authorization: Bearer <JWT>` con un JWT válido.  
Roles permitidos: `user`, `admin`.

---

## GET /v1/agent/tasks

Lista todas las tareas programadas del usuario autenticado, ordenadas por fecha de creación descendente.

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
      "ownerId": "673f1a2b3c4d5e6f7a8b9c0f",
      "promptId": "664f1a2b3c4d5e6f7a8b9c0d",
      "name": "Analisis Diario",
      "portfolioId": "6a086c0d56ba99b7b652e913",
      "listPortfolios": ["6a086c0d56ba99b7b652e913", "6a086c0d56ba99b7b652e914"],
      "description": "Analisis diario del portfolio",
      "executionDays": ["monday", "tuesday", "wednesday", "thursday", "friday"],
      "executionHour": "09:00",
      "executionRepetition": "1",
      "taskPrompt": "",
      "history": [],
      "enabled": true,
      "reasoningEffort": "medium",
      "nextRunAt": "2026-06-08T09:00:00.000Z",
      "createdAt": "2026-05-23T08:00:00.000Z",
      "updatedAt": "2026-05-24T06:00:00.000Z"
    }
  ]
}
```

| Status | Significado |
|--------|-------------|
| `200` | Lista de tareas (puede ser vacía) |

---

## GET /v1/agent/tasks/{id}

Obtiene los detalles de una tarea específica.

```bash
curl 'http://localhost:5010/v1/agent/tasks/664f1a2b3c4d5e6f7a8b9c0e' \
  -H 'Authorization: Bearer <JWT>'
```

**Response (200):**
```json
{
  "success": true,
  "data": {
    "_id": "664f1a2b3c4d5e6f7a8b9c0e",
    "name": "Analisis Diario",
    "executionDays": ["monday", "tuesday", "wednesday", "thursday", "friday"],
    "executionHour": "09:00",
    "executionRepetition": "1",
    "enabled": true,
    "reasoningEffort": "medium",
    "nextRunAt": "2026-06-08T09:00:00.000Z",
    ...
  }
}
```

| Status | Significado |
|--------|-------------|
| `200` | Tarea encontrada |
| `404` | Tarea no encontrada |

---

## POST /v1/agent/tasks

Crea una nueva tarea programada. Valida que el `promptId` exista y pertenezca al usuario.

**Request body:**

| Campo | Tipo | Requerido | Default | Descripción |
|-------|------|-----------|---------|-------------|
| `promptId` | string (ObjectId) | **sí** | — | ID del prompt a ejecutar |
| `name` | string | no | `""` | Nombre descriptivo de la tarea |
| `portfolioId` | string | no | `null` | Portfolio principal para ejecutar el análisis |
| `listPortfolios` | string[] | no | `[]` | Lista de portfolios adicionales |
| `description` | string | no | `""` | Descripción de la tarea |
| `executionDays` | string[] | no | `[]` | Días de la semana: `monday`, `tuesday`, `wednesday`, `thursday`, `friday`, `saturday`, `sunday` |
| `executionHour` | string | no | `"09:00"` | Hora de ejecución en formato `HH:mm` (24h) |
| `executionRepetition` | string | no | `"1"` | Número de veces que se repite en el horario |
| `taskPrompt` | string | no | `""` | Prompt adicional o instrucciones específicas para esta tarea |
| `reasoningEffort` | string | no | `"medium"` | Nivel de razonamiento: `low`, `medium`, `high` |

> Si `executionDays` está vacío, `nextRunAt` se guarda como `null` y la tarea no se ejecutará automáticamente hasta que se configuren días.

```bash
curl -X POST 'http://localhost:5010/v1/agent/tasks' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{
    "promptId": "664f1a2b3c4d5e6f7a8b9c0d",
    "name": "Analisis Semanal",
    "portfolioId": "6a086c0d56ba99b7b652e913",
    "description": "Analisis cada lunes y viernes",
    "executionDays": ["monday", "friday"],
    "executionHour": "09:00",
    "executionRepetition": "1",
    "reasoningEffort": "high"
  }'
```

Al crear una tarea, el sistema:
1. Arranca el scheduler automático si no estaba corriendo
2. Genera automáticamente un **access token** asociado a la tarea con permiso `execute_agent` (rate limit: 10 req/min)

**Response (201):**
```json
{
  "success": true,
  "data": {
    "task": { "...la tarea creada..." }
  }
}
```

| Status | Significado |
|--------|-------------|
| `201` | Tarea creada |
| `400` | `promptId` requerido, o el prompt no existe / no pertenece al usuario |

---

## PUT /v1/agent/tasks/{id}

Actualiza una tarea existente. Solo se envían los campos a modificar.

Campos modificables: `promptId`, `name`, `portfolioId`, `listPortfolios`, `description`, `executionDays`, `executionHour`, `executionRepetition`, `taskPrompt`, `enabled`, `reasoningEffort`.

```bash
curl -X PUT 'http://localhost:5010/v1/agent/tasks/664f1a2b3c4d5e6f7a8b9c0e' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{
    "enabled": false,
    "description": "Tarea desactivada temporalmente",
    "executionDays": ["monday", "wednesday", "friday"]
  }'
```

Si se modifican campos de schedule (`executionDays`, `executionHour`, `executionRepetition`), el sistema recalcula automáticamente `nextRunAt`.

**Response (200):**
```json
{
  "success": true,
  "data": { "...la tarea actualizada..." }
}
```

| Status | Significado |
|--------|-------------|
| `200` | Tarea actualizada |
| `400` | Error de validación (ej: promptId no existe) |
| `404` | Tarea no encontrada |

---

## DELETE /v1/agent/tasks/{id}

Elimina una tarea programada. También revoca todos los access tokens asociados a la tarea (`revokeAccessTokensByCollection`).

```bash
curl -X DELETE 'http://localhost:5010/v1/agent/tasks/664f1a2b3c4d5e6f7a8b9c0e' \
  -H 'Authorization: Bearer <JWT>'
```

**Response (200):**
```json
{ "success": true }
```

| Status | Significado |
|--------|-------------|
| `200` | Tarea eliminada |
| `404` | Tarea no encontrada |

---

## POST /v1/agent/tasks/{id}/run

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

| Campo | Descripción |
|-------|-------------|
| `contentLength` | Caracteres generados por el LLM en la respuesta final |
| `turnCount` | Número de ciclos herramienta→LLM ejecutados (máx 5) |

| Status | Significado |
|--------|-------------|
| `200` | Tarea ejecutada |
| `404` | Tarea no encontrada, o prompt asociado no encontrado |
| `500` | Error del LLM, API de integración, o error interno |

---

## Esquema MongoDB — Collection `AgentTask`

| Campo | Tipo | Default | Descripción |
|-------|------|---------|-------------|
| `ownerId` | ObjectId | — | ID del usuario propietario (indexado) |
| `promptId` | ObjectId | — | Ref a `AgentPrompts` |
| `name` | string | `""` | Nombre de la tarea |
| `portfolioId` | string | `null` | Portfolio principal |
| `listPortfolios` | string[] | `[]` | Portfolios adicionales |
| `description` | string | `""` | Descripción |
| `executionDays` | string[] | `[]` | Días de ejecución (`"monday"`..`"sunday"`) |
| `executionHour` | string | `"09:00"` | Hora en formato HH:mm |
| `executionRepetition` | string | `"1"` | Repeticiones en el horario |
| `taskPrompt` | string | `""` | Prompt específico de la tarea |
| `history` | string[] | `[]` | Historial de ejecuciones (IDs de resultados) |
| `enabled` | boolean | `true` | Si la tarea está activa |
| `reasoningEffort` | string | `"medium"` | `"low"`, `"medium"`, o `"high"` |
| `nextRunAt` | Date | `null` | Próxima ejecución programada |

---

## Errores Comunes

| Status | Significado |
|--------|-------------|
| `400` | Parámetros requeridos faltantes o validación fallida |
| `401` | JWT faltante o inválido |
| `404` | Tarea no encontrada |
| `500` | Error interno, error de LLM, o error de API de integración |
