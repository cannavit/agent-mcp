# STREAM V2 — Reasoning y Parámetros Avanzados en Streaming

## Endpoints Afectados

| Endpoint | Método | Handler | Descripción |
|----------|--------|---------|-------------|
| `/v1/agent/chat` | POST | `handleChat` → `handleStream` | Chat agente con MCP tools + razonamiento |
| `/v1/agent/chat/playground` | POST | `handleChatPlayground` | Playground con/sin MCP tools + razonamiento |

---

## 1. reasoning_content — Thinking del Modelo en Streaming

### Qué es

Muchos modelos (DeepSeek-R1, Kimi-K2 Thinking, Qwen-3 thinking) devuelven su **cadena de pensamiento** en un campo separado del contenido final:

```
delta: {
  content: "Respuesta final al usuario...",
  reasoning_content: "Primero analizo el portfolio... luego calculo riesgo..."
}
```

El servidor ahora captura `reasoning_content` (DeepSeek) y `reasoning` (Kimi/Qwen) y los reenvía al cliente como eventos SSE independientes.

### Formato del Evento

```
data: {"type":"reasoning","data":"El usuario pide gestionar el portafolio. Primero obtengo contexto..."}
```

El reasoning se envía **en paralelo** al contenido normal. La secuencia SSE puede verse así:

```
data: {"choices":[{"delta":{"content":"## 📊"}}]}
data: {"type":"reasoning","data":"Analizando posiciones abiertas..."}
data: {"choices":[{"delta":{"content":" Resumen del Ciclo"}}]}
data: {"type":"reasoning","data":"Hay 2 posiciones abiertas con +3.2% y -1.1%..."}
data: {"type":"reasoning","data":"Calculando allocación según reglas de riesgo..."}
data: {"choices":[{"delta":{"content":"\n\n**Capital:** $10,000"}}]}
data: {"type":"complete","data":{"response":"...","history":[...]}}
```

### Consumo desde el Frontend

```javascript
// Escuchar reasoning en el stream SSE
const decoder = new TextDecoder();
const reader = response.body.getReader();

while (true) {
  const { done, value } = await reader.read();
  if (done) break;

  const chunk = decoder.decode(value);
  const lines = chunk.split("\n");

  for (const line of lines) {
    if (!line.startsWith("data: ")) continue;
    const data = JSON.parse(line.slice(5));

    if (data.type === "reasoning") {
      // Mostrar "thinking bubble" en la UI
      updateThinkingBubble(data.data);
    } else if (data.choices?.[0]?.delta?.content) {
      // Renderizar contenido normal
      appendContent(data.choices[0].delta.content);
    } else if (data.type === "complete") {
      // Finalizar sesión
      onComplete(data.data);
    } else if (data.type === "status") {
      // Mostrar estado "Ejecutando N herramienta(s)..."
      updateStatus(data.message);
    }
  }
}
```

### UI Suggestion: Thinking Bubble

```
┌──────────────────────────────────────┐
│  💭 Analizando posiciones abiertas…  │
│  💭 Hay 2 posiciones con +3.2%…      │
│  💭 Calculando allocación…           │
├──────────────────────────────────────┤
│  ## 📊 Resumen del Ciclo             │
│                                      │
│  **Capital:** $10,000                │
│  ...                                 │
└──────────────────────────────────────┘
```

**Recomendaciones de implementación:**

1. **Mostrar reasoning en un contenedor colapsable** con animación de typing
2. **Ocultar reasoning automáticamente** cuando empieza a llegar `content` (la respuesta final)
3. **Usar un icono 💭 o 🤔** para diferenciarlo del contenido final
4. **No persistir el reasoning** en el historial — solo es para experiencia en vivo
5. **Timeout**: si no hay reasoning en 5s, ocultar el bubble

---

## 2. reasoningEffort — Control de Profundidad de Razonamiento

### Cómo se configura

El parámetro `reasoningEffort` controla cuánto "piensa" el modelo antes de responder. Se puede configurar de 2 formas:

| Fuente | Prioridad | Descripción |
|--------|-----------|-------------|
| Body del request | **Alta** | Enviar `"reasoningEffort": "high"` en el POST body |
| ChatSetting (DB) | Baja | Configuración persistente del portfolio |

### Valores soportados

| Valor | Efecto | Uso recomendado |
|-------|--------|-----------------|
| `"low"` | Razonamiento mínimo, respuestas rápidas | Ciclos rápidos, consultas simples |
| `"medium"` | Balance entre velocidad y profundidad | Defecto para operación normal |
| `"high"` | Razonamiento profundo, mayor calidad | Análisis detallado, decisiones complejas |

### Ejemplo de uso

**Request:**
```json
POST /v1/agent/chat/playground
{
  "prompt": "analiza el portfolio y sugiere mejoras",
  "systemPrompt": "Eres un Senior Portfolio Manager...",
  "portfolioId": "6a16be77ae05fa0207486ef2",
  "reasoningEffort": "high",
  "stream": true
}
```

### ¿Qué modelo usar con reasoningEffort?

Los modelos que soportan `reasoning_effort` en API compatible con OpenAI:

| Modelo | reasoningEffort | reasoning_content | Notas |
|--------|----------------|-------------------|-------|
| DeepSeek-R1 (deepseek/deepseek-r1-0528) | ✅ low/medium/high | ✅ | Máxima calidad de razonamiento |
| OpenAI o3-mini / o4-mini | ✅ low/medium/high | ❌ (solo response) | Bueno pero caro |
| OpenAI o1 / o3 | ✅ low/medium/high | ❌ | Muy caro, solo casos críticos |
| Kimi-K2 Thinking (kimi-k2-thinking) | ❌ (usa reasoning:true) | ✅ (como "reasoning") | Alternativa gratuita |

**Recomendación:** DeepSeek-R1 con `reasoningEffort: "high"` + captura de `reasoning_content` para máxima transparencia.

---

## 3. Ejemplo Completo — Chat con Razonamiento

### Request
```bash
curl -X POST "http://localhost:5010/v1/agent/chat/playground" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $JWT" \
  -d '{
    "prompt": "gestiona mi portafolio",
    "systemPrompt": "Eres un Senior Portfolio Manager...",
    "portfolioId": "6a16be77ae05fa0207486ef2",
    "model": "deepseek/deepseek-r1-0528",
    "reasoningEffort": "high",
    "stream": true
  }'
```

### Response (SSE stream)
```
data: {"type":"reasoning","data":"Analizando portafolio 6a16be77..."}
data: {"type":"reasoning","data":"Obteniendo contexto del portfolio..."}
data: {"type":"status","message":"Ejecutando 1 herramienta(s)..."}
data: {"choices":[{"delta":{"content":"## 📊 Resumen"}}]}
data: {"choices":[{"delta":{"content":" del Ciclo"}}]}
data: {"type":"reasoning","data":"Calculando allocación de capital..."}
data: {"choices":[{"delta":{"content":"\n\n**Capital:** $10,000"}}]}
data: {"type":"complete","data":{"response":"...","history":[...],"model":"deepseek/deepseek-r1-0528","turns":1}}
data: [DONE]
```

---

## 4. Arquitectura Interna

```
Cliente (Frontend)          Servidor (MCP)                LLM Provider
      │                          │                            │
      │── POST /v1/agent/chat ──►│                            │
      │   reasoningEffort: high  │                            │
      │                          │── POST /chat/completions ──►│
      │                          │   reasoning_effort: high   │
      │                          │   stream: true             │
      │                          │                            │
      │                          │◄── SSE stream ─────────────│
      │◄── SSE stream ───────────│   delta.content            │
      │   type: reasoning        │   delta.reasoning_content  │
      │   type: status           │   delta.tool_calls         │
      │   choices[].delta.content│                            │
      │   type: complete         │                            │
```

- El servidor **no modifica** el reasoning_content — lo reenvía tal cual
- El servidor **sí procesa** tool_calls (ejecuta MCP tools multi-turn)
- El reasoning se envía **solo en streaming** — las respuestas no-streaming no incluyen reasoning

---

## 5. Limitaciones Actuales

1. **No-streaming**: `reasoning_content` no se incluye en respuestas no-streaming
2. **Historial**: El reasoning no se persiste en el historial de mensajes
3. **Multi-turn**: En ciclos con múltiples tool_calls, el reasoning de cada turno se envía secuencialmente
4. **Modelo específico**: Solo modelos que soportan `reasoning_content`/`reasoning` en el delta generan estos eventos
