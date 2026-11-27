# Lección 5 — Pensamiento (thinking) y effort

[← Anterior](04-herramientas-y-tool-runner.md) · [Índice](README.md) · [Siguiente: Herramientas del servidor →](06-herramientas-del-servidor.md)

## Objetivo

Entender el pensamiento de Claude, cómo verlo y cómo controlar cuánto piensa, validándolo en los 5 modelos del curso.

## Conceptos

- **Pensamiento / cadena de pensamiento (chain of thought)**: el razonamiento paso a paso que Claude hace *antes* de responder o usar una herramienta (qué opciones hay, qué falta, qué conviene).
- **Thinking adaptativo** (`thinking: { type: "adaptive" }`): Claude decide **si** piensa y **cuánto**. En preguntas fáciles puede no pensar nada.
- **`display`**: controla solo si *ves* el pensamiento.
  - Por defecto (`"omitted"`): el bloque `thinking` llega con texto vacío.
  - `"summarized"`: devuelve un **resumen** legible. El razonamiento crudo nunca se expone.
- **`effort`**: cuánto esfuerzo invierte. Va **dentro de `output_config`**, no junto a `thinking`.
  `low` · `medium` · `high` · `xhigh` · `max`

```ts
thinking: { type: "adaptive", display: "summarized" },
output_config: { effort: "high" },
```

## Validación en los modelos que usamos

### Pensamiento oculto por defecto
En **todos** los modelos (no solo Opus 5) el texto del pensamiento viene vacío si no pides `"summarized"`. En una pregunta fácil, Haiku y Sonnet decidieron no pensar (0 bloques); los Opus pensaron un poco.

### ¿Se puede apagar? (`thinking: { type: "disabled" }`)

| Modelo | Resultado |
|---|---|
| Haiku 5.5 | ✅ Aceptado (con effort ≤ `high`) |
| Sonnet 5 | ✅ Aceptado |
| **Sonnet 5.5** | ❌ 400 → usar `{ type: "between_tools" }` |
| Opus 5 | ✅ Aceptado (con effort ≤ `high`) |
| **Opus 5.5** | ❌ 400 → no se apaga; se controla solo con `effort` |

### Effort predeterminado (corrección al curso)

| Modelo | Default |
|---|---|
| Opus 5, Sonnet 5, Sonnet 5.5 | `high` |
| **Opus 5.5, Haiku 5.5** | **`medium`** → ponlo explícito si quieres `high` |

### Barrido de effort en Opus 5.5 (planear un road trip)

| effort | Tokens salida | ¿Pensó? | Tiempo | Herramientas pedidas |
|---|---|---|---|---|
| low | 215 | No | 2.0 s | 4 |
| medium | 470 | Sí | 3.9 s | 7 |
| high | 424 | Sí | 3.6 s | 6 |

- `low` → más barato y rápido, menos exploración.
- `medium` vs `high` casi igual en una tarea simple: subir effort no siempre mejora el resultado. Hay que medir.

## Consideraciones de costo

- El pensamiento **se cobra aunque no lo veas**: cuenta en `output_tokens`.
- También **consume `max_tokens`** → usar valores altos (≈16 000) para no cortar la respuesta.
- `effort` es la palanca principal para equilibrar calidad y costo dentro de un mismo modelo.

## Thinking + herramientas

- Con herramientas, Claude piensa antes de elegir cuáles usar (en el road trip pidió el clima de 4–8 ciudades en paralelo).
- **Al continuar el bucle, devuelve los bloques `thinking` intactos**: `messages.push({ role: "assistant", content: response.content })` ya lo hace, y el Tool Runner también. No filtres solo el texto.

## Para recordar
- [ ] `effort` va en `output_config`.
- [ ] `display: "summarized"` para ver el resumen; por defecto está vacío.
- [ ] Opus 5.5 y Sonnet 5.5 no aceptan `disabled`.
- [ ] Opus 5.5 y Haiku 5.5 usan `medium` por defecto.
- [ ] El pensamiento se paga aunque esté oculto.
