# Lección 4 — Herramientas y Tool Runner

[← Anterior](03-primer-agente.md) · [Índice](README.md) · [Siguiente: Pensamiento →](05-pensamiento.md)

## Objetivo

1. Definir **dos** herramientas y observar cuál elige Claude y en qué orden.
2. Reemplazar el bucle manual por el **Tool Runner** de la SDK con schemas **Zod**.

## Una herramienta es (básicamente) un JSON

```json
{
  "name": "lookup_building_code",
  "description": "Look up a specific building code section by its identifier...",
  "input_schema": { "type": "object", "properties": { "section": { "type": "string" } }, "required": ["section"] }
}
```

- **`description` es lo más importante**: es lo único que Claude lee para decidir si y cuándo usar la herramienta.
- Cuando Claude decide usarla, la respuesta trae `stop_reason: "tool_use"` → entras al bucle.

## Parte 1 — Dos herramientas: `get_weather` y `get_forecast`

Pregunta: *"Viajo 3 días a Denver. ¿Qué clima hay hoy y los próximos días?"*

```
[iteración 1] tool_use — 2 herramientas (en paralelo)
  #1 get_weather({"city":"Denver"})
  #2 get_forecast({"city":"Denver"})
[iteración 2] end_turn
```

### Observaciones
- **Cuál eligió**: ambas. La pregunta tenía dos partes y cada una coincidía con la `description` de una herramienta.
- **Orden**: las pidió **en paralelo** (misma respuesta) porque ninguna dependía de la otra.
- **Secuencial** solo ocurre si una herramienta necesita el resultado de otra (ej. `find_city(airport)` → luego `get_weather`). Lo decide Claude.
- **Todos los `tool_result` en un solo mensaje `user`**. Si se separan, Claude tiende a dejar de pedir en paralelo → más vueltas, más costo.

### Trampa en el código del curso
`if (stop_reason !== "tool_use")` trata `max_tokens` y `refusal` como respuesta final válida → podría imprimir una respuesta cortada como si estuviera bien. Se agregó un aviso "Stopped early".

## Parte 2 — Tool Runner + Zod

Problema: con el bucle manual, cada herramienta nueva implica más schema JSON, más `switch`, más casting sin validación.

```ts
const weatherTool = betaZodTool({
  name: "get_weather",
  description: "Get today's current weather for a city.",
  inputSchema: z.object({ city: z.string().describe("The city to check") }),
  run: async ({ city }) => getWeather(city),
});

const runner = client.beta.messages.toolRunner({ model, max_tokens, max_iterations: 10, messages, tools: [weatherTool, forecastTool] });
const finalMessage = await runner;
```

### Qué te ahorra

| Bucle manual | Tool Runner |
|---|---|
| JSON Schema a mano | Zod lo genera |
| `switch` en `runTool` | Cada herramienta trae su `run` |
| `input as {...}` sin validar | Entrada tipada y validada |
| `while` + `stop_reason` + `push` de mensajes | Lo hace el runner |
| Contador de iteraciones | `max_iterations` |

- **El bucle sigue existiendo**, solo que lo maneja la SDK. Claude sigue sin ejecutar nada: el runner llama a tu `run`.
- `for await (const message of runner)` permite observar cada vuelta; `await runner` da solo el mensaje final.
- Igual hay que revisar `finalMessage.stop_reason` (puede terminar por límite de iteraciones o `max_tokens`).
- Está en `client.beta` → la interfaz podría cambiar en versiones futuras.
- Alternativa sin Zod: `betaTool()` acepta JSON Schema crudo + `run`.

## Para recordar
- [ ] Escribe buenas `description`: deciden qué herramienta se usa.
- [ ] Herramientas independientes → paralelo; dependientes → secuencia.
- [ ] Resultados de una vuelta: un solo mensaje.
- [ ] Tool Runner = mismo bucle, menos código repetido.
