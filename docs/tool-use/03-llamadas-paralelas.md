# Lección 3 — Llamadas paralelas a herramientas: reduce la latencia

[← Anterior](02-uso-estricto.md) · [Índice](README.md) · [Siguiente →](04-streaming-de-herramientas.md)

## Objetivo

Si las herramientas que Claude pide no dependen unas de otras, Claude las pide **todas en una sola respuesta**, y lo hace por defecto. Si tu código las ejecuta una tras otra, el usuario espera la **suma** de los tiempos; si las ejecuta a la vez, solo espera a **la más lenta**.

## Las 4 reglas del bucle

1. **Lee todos los bloques `tool_use`**, no solo el primero. Un bucle hecho para una sola llamada deja dos llamadas sin resultado, y la API da 400.
2. **Ejecútalas a la vez** cuando solo leen datos y no dependen unas de otras. Si cambian datos o deben ir en orden, ejecútalas una tras otra.
3. **Un `tool_result` por cada `tool_use`** (`tool_use_id` = el `id` de la llamada), y **todos en un solo mensaje `user`**.
4. **Un fallo es un resultado, no una excepción**: `content` dice qué pasó y qué intentar, con `is_error: true`. Así el bucle sigue y los demás resultados no se pierden.

| Python (curso) | TypeScript (esta práctica) |
|---|---|
| `[b for b in resp.content if b.type == "tool_use"]` | `resp.content.filter((b) => b.type === "tool_use")` |
| `ThreadPoolExecutor().map(run_tool, calls)` | `Promise.all(calls.map(runTool))` |
| `try/except` → `is_error: True` | `try/catch` dentro de `runTool` |

En TypeScript, `Promise.all` **rechaza en cuanto una promesa falla** y se pierden los demás resultados. Por eso el `try/catch` va dentro de `runTool`, que **nunca lanza**. `Promise.allSettled` sería la otra opción.

## Práctica

En `src/tool-use/l3/`:

- `tools.ts`: las 3 búsquedas de la lección (`get_project_status`, `get_site_weather`, `get_permit_state`), con `strict: true`. Simulan la espera a otros sistemas (3, 4 y 2.5 s), y el permiso puede fallar a propósito con un 503.
- `parallel.ts`: el bucle con `runTool` y tres formas de devolver los resultados:
  - `joined`: un solo mensaje, la forma correcta;
  - `split-user`: un mensaje `user` por resultado;
  - `split-history`: el turno del asistente reescrito como si hubiera pedido las herramientas una por una.

Modelo: **`claude-sonnet-5-5`** (el curso usa `claude-sonnet-5`).

### Resultados (2026-12-16)

**Tiempo de una verificación del sitio** (2 llamadas al modelo + 3 herramientas, ×3 cada modo):

| Ejecución | Total | Modelo | Herramientas |
|---|---|---|---|
| Una tras otra | 16.0 · 14.7 · 16.1 s | 5.2–6.6 s | **9.5 s** (la suma) |
| En paralelo | 8.1 · 8.5 · 11.7 s | 4.1–7.7 s | **4.0 s** (la más lenta) |

- En promedio, **15.6 → 9.4 s (−40%)**. El curso midió 19.9 → 10.8 s.
- Las herramientas bajan exactamente de la suma a la más lenta. Lo que queda es **el tiempo del modelo**, que varía entre ejecuciones y no se acelera ejecutando las herramientas en paralelo.

**Falla el servicio de permisos:** Claude usó los 2 resultados buenos, **reintentó solo el permiso** (respuestas con 3 llamadas y luego 1), porque el mensaje de error decía "retry in a minute", y respondió que el permiso quedaba sin verificar: *"Conviene reintentar la consulta del permiso en unos minutos antes de dar luz verde."* Un mensaje de error útil cambia lo que hace Claude.

**4 verificaciones en una conversación** (`joined` vs. `split-history`): en los dos modos hubo 3 llamadas por respuesta en los 4 turnos. Costo: $0.044 y $0.045.

### Validación contra la API actual

| Afirmación de la lección | Hoy (Sonnet 5.5) | |
|---|---|---|
| Claude pide varias herramientas en una respuesta por defecto | 3 llamadas en las 18 respuestas que pidieron herramientas | ✅ |
| Si falta un `tool_result`, la API rechaza la solicitud | 400: *"`tool_use` ids were found without `tool_result` blocks immediately after"*. `countTokens` lo detecta gratis | ✅ |
| Ejecutar en paralelo reduce la latencia | −40% en total | ✅ |
| `is_error` evita que el bucle se detenga | Sí, y Claude reintenta solo lo que falló | ✅ |
| Un resultado por mensaje reduce el paralelismo | **Si son mensajes `user` seguidos, la API los junta: los mismos 1145 tokens que un solo mensaje, así que el modelo ve lo mismo.** Con el historial reescrito, en 4 turnos no se notó el efecto | ⚠️ |
| — | **Texto antes de los `tool_result` en el mismo mensaje → 400.** Los resultados van primero; el texto, si hace falta, después | 💡 |
| — | Reescribir el turno del asistente **no dio 400** por el pensamiento ligado al historial, pero la guía de migración dice que "puede o no": si no falla, el modelo lee un pensamiento desactualizado | ⚠️ |

Aunque hoy no se vea el efecto en el paralelismo, la regla sigue valiendo: un solo mensaje con todos los resultados, y un historial **append-only**, sin reescribir turnos.

### Comandos

| Comando | Qué hace | Costo |
|---|---|---|
| `npm run tools:parallel -- probe` | Qué acepta la API: resultados faltantes, partidos, texto antes (con `countTokens`) | gratis |
| `npm run tools:parallel -- crash` | `Promise.all` sin try/catch vs. `runTool` cuando falla una herramienta (sin API) | gratis |
| `npm run tools:parallel -- timing --run` | Una tras otra vs. en paralelo, ×3 (`--reps=N`), tope de $1 | ~$0.05 |
| `npm run tools:parallel -- error --run` | El servicio de permisos falla; ver la respuesta final | ~$0.01 |
| `npm run tools:parallel -- split --run` | 4 verificaciones: `joined` vs. `split-history` | ~$0.09 |

## Para recordar

- [ ] Recoge **todos** los `tool_use` de la respuesta; si falta un `tool_result`, la API da 400.
- [ ] Ejecuta a la vez las herramientas independientes de solo lectura. Las que cambian datos o dependen del orden van una tras otra.
- [ ] Un `tool_result` por llamada, todos en **un** mensaje `user`, y **antes** de cualquier texto.
- [ ] En TS, `Promise.all` pierde todo si una herramienta lanza: el `try/catch` va dentro de `runTool`, y `runTool` nunca lanza.
- [ ] Un fallo vuelve como resultado con `is_error: true` y un mensaje que diga **qué pasó y qué hacer**: Claude lo usa para decidir si reintenta.
- [ ] Ejecutar en paralelo solo acelera **las herramientas**. Lo que queda es el tiempo del modelo.
- [ ] No reescribas el historial (append-only): con el pensamiento ligado a la conversación, puede dar 400 o dejar que el modelo lea un pensamiento desactualizado.
