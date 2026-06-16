# Scheduler HTTP Tasks API

CRUD para gestionar schedulers en BullMQ que ejecutan HTTP calls de forma repetitiva según cron expressions.

---

## Authorization

Todos los endpoints requieren header `Authorization: Bearer <JWT>` con un JWT válido.

---

## GET /v1/scheduler-task

Lista todos los schedulers registrados en BullMQ.

```bash
curl 'http://localhost:5010/v1/scheduler-task' \
  -H 'Authorization: Bearer <JWT>'
```

**Response (200):**

```json
{
  "success": true,
  "data": [
    {
      "name": "check-tools",
      "cron": "30 * * * *",
      "count": 10,
      "tz": null,
      "data": {
        "taskId": "check-tools",
        "type": "http-request",
        "data": {
          "url": "http://localhost:5010/tools",
          "method": "GET",
          "headers": { "accept": "application/json" },
          "body": null,
          "description": ""
        }
      },
      "opts": null
    }
  ]
}
```

| Status | Significado |
|--------|-------------|
| `200` | Lista de schedulers |
| `401` | JWT faltante o inválido |
| `503` | Redis no configurado |

---

## GET /v1/scheduler-task/{id}

Obtiene un scheduler específico por su nombre (id).

```bash
curl 'http://localhost:5010/v1/scheduler-task/check-tools' \
  -H 'Authorization: Bearer <JWT>'
```

**Response (200):**

```json
{
  "success": true,
  "data": {
    "name": "check-tools",
    "cron": "30 * * * *",
    "count": 10,
    "tz": null,
    "data": { ... },
    "opts": null
  }
}
```

| Status | Significado |
|--------|-------------|
| `200` | Scheduler encontrado |
| `401` | JWT faltante o inválido |
| `404` | Scheduler no encontrado |
| `503` | Redis no configurado |

---

## POST /v1/scheduler-task?cron={cron}&count={count}

Crea un scheduler. El `name` en el body es el **id único** (mandatorio). Si ya existe un scheduler con ese nombre, se actualiza (upsert).

**Query parameters:**

| Param | Requerido | Descripción |
|-------|-----------|-------------|
| `cron` | sí | Expresión cron estándar (5 campos). Ej: `30 * * * *` |
| `count` | no | Límite máximo de ejecuciones. Si se omite, se repite indefinidamente |

**Request body:**

| Campo | Tipo | Requerido | Descripción |
|-------|------|-----------|-------------|
| `name` | string | **sí** | Nombre único del scheduler (usado como job id en BullMQ) |
| `url` | string | sí | URL completa del HTTP call a ejecutar |
| `method` | string | sí | Método HTTP: `GET`, `POST`, `PUT`, `DELETE`, `PATCH`, `HEAD` |
| `headers` | object | no | Cabeceras HTTP (ej: `Authorization`, `Content-Type`) |
| `body` | any | no | Body para métodos POST/PUT. Se serializa a JSON automáticamente |
| `description` | string | no | Descripción opcional |

```bash
curl -X POST 'http://localhost:5010/v1/scheduler-task?cron=30%20*%20*%20*%20*&count=10' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "check-tools",
    "url": "http://localhost:5010/tools",
    "method": "GET",
    "headers": {
      "accept": "application/json",
      "authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6I..."
    }
  }'
```

**Response (201):**

```json
{
  "message": "Scheduler task created",
  "name": "check-tools",
  "cron": "30 * * * *",
  "count": 10
}
```

| Status | Significado |
|--------|-------------|
| `201` | Scheduler creado o actualizado |
| `400` | Parámetros requeridos faltantes |
| `401` | JWT faltante o inválido |
| `503` | Redis no configurado |

---

## PUT /v1/scheduler-task/{id}?cron={cron}&count={count}

Actualiza un scheduler existente. El id se toma del path parameter. El body contiene los nuevos valores de la tarea.

```bash
curl -X PUT 'http://localhost:5010/v1/scheduler-task/check-tools?cron=0%20*%20*%20*%20*' \
  -H 'Authorization: Bearer <JWT>' \
  -H 'Content-Type: application/json' \
  -d '{
    "url": "http://localhost:5010/tools",
    "method": "GET",
    "headers": { "accept": "application/json" },
    "description": "Actualizado: cada hora"
  }'
```

**Response (200):**

```json
{
  "message": "Scheduler task updated",
  "name": "check-tools",
  "cron": "0 * * * *",
  "count": null
}
```

| Status | Significado |
|--------|-------------|
| `200` | Scheduler actualizado |
| `400` | Parámetros requeridos faltantes |
| `401` | JWT faltante o inválido |
| `404` | Scheduler no encontrado |
| `503` | Redis no configurado |

---

## DELETE /v1/scheduler-task/{id}

Elimina un scheduler de BullMQ. Los jobs pendientes no se eliminan, pero no se crearán nuevos.

```bash
curl -X DELETE 'http://localhost:5010/v1/scheduler-task/check-tools' \
  -H 'Authorization: Bearer <JWT>'
```

**Response (200):**

```json
{
  "success": true,
  "message": "Scheduler \"check-tools\" removed"
}
```

| Status | Significado |
|--------|-------------|
| `200` | Scheduler eliminado |
| `401` | JWT faltante o inválido |
| `404` | Scheduler no encontrado |
| `503` | Redis no configurado |

---

## Cómo funciona

1. `POST` y `PUT` llaman a `queue.upsertJobScheduler(name, { pattern, limit }, { name: 'http-request', data })`
2. BullMQ registra el scheduler en Redis y programa jobs según el cron
3. El worker (`src/scheduler/workers.ts`) recibe cada job, identifica `type === 'http-request'`, y ejecuta `fetch(url, { method, headers, body })`
4. Si el HTTP call falla (status no-2xx), el worker lanza error y BullMQ lo reporta como failed job
5. `DELETE` llama a `queue.removeJobScheduler(name)` para eliminar el scheduler

### Comportamiento del worker

- Métodos GET/HEAD ignoran el `body`
- Para POST/PUT, si `body` es objeto se serializa a JSON y se añade `content-type: application/json` automáticamente si no está especificado
- Logs en consola de cada ejecución: método, URL, status code

---

## Gestión via Bull Board Dashboard

```
http://localhost:5010/dash
```

Desde el dashboard puedes ver jobs pendientes, activos, completados y fallidos, inspeccionar datos, reintentar jobs fallidos, y eliminar schedulers (sección "Job Schedulers" → "Remove").

---

## Ejemplos de cron expressions

| Expresión | Significado |
|-----------|-------------|
| `* * * * *` | Cada minuto |
| `30 * * * *` | Minuto :30 de cada hora |
| `0 */6 * * *` | Cada 6 horas |
| `0 9 * * 1-5` | 9:00 AM, lunes a viernes |
| `0 0 1 * *` | Primer día del mes a medianoche |

---

## Notas técnicas

- El `name` del body en POST es el **job id** en BullMQ. Se usa como identificador único.
- `upsertJobScheduler()` crea si no existe, actualiza si ya existe.
- No hay eliminación automática al completar las `count` ejecuciones — el scheduler permanece en Redis pero no genera más jobs. Elimínalo via `DELETE` o desde el dashboard.
- El método HTTP se normaliza a mayúsculas (`GET`, `POST`, etc.).
