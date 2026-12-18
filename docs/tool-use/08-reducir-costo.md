# Lección 8 — Reduce el costo de los flujos con mucho uso de herramientas

[← Anterior](07-computer-use.md) · [Índice](README.md) · Siguiente → _(pendiente)_

## Objetivo

Un agente con herramientas **reenvía todo en cada solicitud**: las definiciones, el system, la pregunta y todos los resultados anteriores. El costo crece con cada llamada. Hay dos funciones que recortan partes **distintas** de ese costo:

| Parte que pesa | Función que la reduce |
|---|---|
| Resultados de herramientas acumulados en el historial | **Llamada programática a herramientas** (PTC): los resultados no entran al contexto |
| Prefijo que se repite igual (definiciones, system) | **Caché de prompts**: el prefijo se lee a una fracción del precio |

Para saber cuál aplicar, primero mide: imprime `usage.input_tokens` en cada respuesta y compara la solicitud 1 con una de las últimas.

## Llamada programática a herramientas

Claude escribe un script en Python que llama a **tus** herramientas. El script se ejecuta en el contenedor de ejecución de código. Cuando llama a una herramienta, el contenedor se pausa y tú recibes un `tool_use` normal. Lo ejecutas, devuelves el `tool_result` y ese resultado va **al script, no a Claude**. Claude solo lee lo que el script imprime.

Requiere cuatro cambios:

1. Agregar `{type: "code_execution_20260120", name: "code_execution"}` a `tools`. También sirve `20260521`.
2. Dar a cada herramienta que el script puede llamar `allowed_callers: ["code_execution_20260120"]`.
3. Reenviar `container: resp.container.id` en la solicitud que lleva los resultados. Mientras haya una llamada pendiente es **obligatorio**: sin él, la API rechaza la solicitud.
4. Describir en la `description` la **forma** del resultado, por ejemplo con JSON y sus campos. El script tiene que parsearlo.

```ts
const tools = [
  { type: "code_execution_20260120", name: "code_execution" },
  { ...LIST_EMPLOYEES, allowed_callers: ["code_execution_20260120"] },
  { ...GET_EMPLOYEE_HOURS, allowed_callers: ["code_execution_20260120"] },
];
// Loop: if stop_reason is "tool_use" or "pause_turn", keep the container and continue.
// A programmatic call's tool_use carries caller: {type: "code_execution_20260120", tool_id: "srvtoolu_…"}.
```

Trampas de la documentación actual que el curso no menciona:

- Si hay llamadas programáticas pendientes, tu respuesta debe tener **solo** bloques `tool_result`, sin texto. Además, deben responderse todas en el mismo mensaje.
- Una llamada pendiente expira en unos **4 minutos**: el script recibe un `TimeoutError`. El `expires_at` del contenedor no es ese plazo.
- No es compatible con `strict: true`, `disable_parallel_tool_use` ni MCP, y `tool_choice` no puede forzarla.
- `allowed_callers` **no es una frontera de seguridad**.
- Los resultados de las llamadas programáticas **no cuentan como tokens** de entrada ni de salida.

Conviene cuando las llamadas **no dependen entre sí**: consultas en lote que se filtran o se agregan. Ayuda poco si Claude tiene que razonar sobre cada resultado antes de decidir la siguiente llamada.

## Caché de prompts para las definiciones

Pon `cache_control` en la **última herramienta** y queda en caché toda la lista: las herramientas se procesan primero, antes del system y los mensajes.

```ts
tools[tools.length - 1] = { ...tools.at(-1), cache_control: { type: "ephemeral" } }; // ttl: "1h" to keep it an hour
```

- **Escribir** cuesta 1.25× el precio de entrada (2× con TTL de 1 h). **Leer** cuesta **0.05×** en Sonnet 5.5; el curso decía 0.1× en Sonnet 5.
- El TTL predeterminado es de 5 minutos y cada lectura lo renueva.
- Cambiar **cualquier** definición invalida toda la caché.
- Con caché, `input_tokens` **no** incluye el prefijo cacheado. Total real = `input_tokens` + `cache_read_input_tokens` + `cache_creation_input_tokens`.
- Si el prefijo es más corto que el mínimo, no se cachea y **no hay error**. En Sonnet 5.5 el mínimo es **512** tokens; el curso decía 1,024 en Sonnet 5.

## La práctica

**Parte 1.** Meridian tiene 40 ingenieros con su hoja de horas de junio de 2026. La pregunta: ¿quién quedó por debajo del 70 % de utilización? Planté 7 casos (uno en 69.9 %) y una **trampa** en exactamente 70.0 %. Cada hoja de horas mide 1,843 tokens; en el curso, unos 1,280. Los modos de [`ptc.ts`](../../src/tool-use/l8/ptc.ts) son:

- `ptc`: llamada programática.
- `classic`: bucle normal; Claude puede pedir varias herramientas a la vez.
- `seq`: bucle con `disable_parallel_tool_use`. Reproduce las 42 solicitudes del curso.
- `--cache`: activa la caché automática del historial.

| Corrida | Modelo | Solicitudes | Tokens de entrada | Costo | Tiempo |
|---|---|---|---|---|---|
| `seq` sin caché (como el curso) | Haiku 5.5 | 42 | 1,714,710 | $0.174 | 42 s |
| _`seq` sin caché, calculado_ | Sonnet 5.5 | 42 | ~1.71 M | _~$3.46_ | |
| `seq` + caché automática | Sonnet 5.5 | 42 | 1,715,332 (97 % lectura) | $0.405 | 81 s |
| `classic` (en paralelo) | Sonnet 5.5 | 3 | 84,764 | $0.206 | 19 s |
| **`ptc`** | Sonnet 5.5 | **3** | **9,385** | **$0.024** | **7 s** |

Las cinco corridas dieron 7/7 y todas excluyeron la trampa. En el curso, con Sonnet 5, fueron 42 solicitudes y 1.12 M tokens ($2.29) contra 3 y 28K ($0.067).

Qué se ve:

- **`ptc`:** la solicitud 1 (4,443 tokens) escribió el script y pidió `list_employees`. En la solicitud 2 el script pidió las **40 hojas a la vez**; marcó `in 0 · out 0` porque es solo la pausa. La solicitud 3 (4,942 tokens) recibió la impresión del script y respondió. Las 40 hojas nunca entraron al contexto.
- **La herramienta de ejecución de código** suma **3,736 tokens** de prompt: la solicitud 1 pasa de 707 a 4,443. Con 2 o 3 llamadas pequeñas, PTC sale **más caro**.
- **Las llamadas en paralelo** ya bajan el bucle clásico de 42 a 3 solicitudes (−95 %). Aun así, las 40 hojas entran una vez (82K tokens), y escribir las 40 llamadas costó 3,123 tokens de salida. PTC cuesta la décima parte.
- **La caché no reduce los tokens, solo el precio.** `seq` con caché procesó los mismos 1.71 M que sin caché, pero cada solicitud escribió solo el resultado nuevo (~1.9K a 1.25×) y leyó el resto a 0.05×. Fue un 88 % más barata que `seq` sin caché en Sonnet.

**Parte 2.** Es un agente con 14 herramientas ([`tools14.ts`](../../src/tool-use/l8/tools14.ts)) que pesan 4,458 tokens (en el curso, 3,305), y 8 preguntas sueltas (una solicitud cada una). Lo ejecuta [`cache.ts`](../../src/tool-use/l8/cache.ts).

| Condición | Entrada de las 8 | Comparado con sin caché |
|---|---|---|
| Sin caché | $0.0721 | — |
| `cache_control` en la última herramienta | **$0.0157** | **−78 %** (curso: −72 %) |
| Caché automática (`cache_control` en la solicitud) | $0.0901 | **+25 %** ❌ |

**Trampa de la caché automática:** el punto de caché queda al **final del último mensaje**, y aquí la pregunta cambia cada vez. Las 8 solicitudes **escribieron** (1.25×) y ninguna leyó, así que salió más caro que no cachear. La caché automática sirve para conversaciones que **crecen**, como el `seq`. Para preguntas sueltas que comparten herramientas, el punto va en la última herramienta.

`probe` comprobó lo que dice el curso, y lo que cambió:

| Prueba | Resultado |
|---|---|
| Prefijo de 485 tokens (system) | ✅ `write 0` dos veces: no se cacheó y no hubo error |
| Prefijo de 868 tokens (2 herramientas) | ⚠️ Se cacheó (`write 868` → `read 868`). En Sonnet 5.5 el mínimo es 512, no 1,024 |
| Edité la descripción de `list_invoices` con la caché caliente | ✅ `read 0 · write 4414`: se perdió toda la caché |

## Validación del curso contra la API actual

| El curso dice | Estado |
|---|---|
| PTC requiere `code_execution_20260120` o posterior y `allowed_callers` | ✅ (`20260521` también sirve) |
| No es compatible con `strict` ni con `disable_parallel_tool_use`; `tool_choice` no la fuerza | ✅ |
| Haiku 4.5 no la soporta | ✅, pero **Haiku 5.5 sí** |
| Disponible en la Claude API, Claude Platform on AWS y Foundry alojado en Anthropic | ✅ (en Foundry alojado en Azure da 400) |
| 42 → 3 solicitudes con las mismas 41 llamadas | ✅ |
| Leer la caché cuesta 0.1×; escribir, 1.25× (2× con 1 h) | ⚠️ En Sonnet 5.5 leer cuesta **0.05×** ($0.10/MTok) |
| Mínimo de 1,024 tokens para cachear | ⚠️ En Sonnet 5.5 es **512** |
| Cambiar una herramienta invalida la caché | ✅ |
| La caché automática "ubica el punto por ti" | ⚠️ Lo pone al final; con preguntas sueltas, todo es escritura |

## Orden recomendado

1. **Mide** `usage` en cada solicitud y localiza qué parte crece.
2. **Caché primero.** Es una línea. Si las solicitudes comparten herramientas, pon el punto en la última herramienta. Si la conversación crece, usa la caché automática.
3. Si las llamadas son **independientes** y sus resultados pesan, prueba **PTC** con una parte del tráfico y compara los tokens facturados.
4. No olvides las **llamadas en paralelo** del bucle clásico (lección 3): estaban activas por defecto y ya recortan casi todo el número de solicitudes.

## Comandos

| Comando | Qué hace | Costo |
|---|---|---|
| `npm run tools:ptc -- truth` | Respuesta correcta y la trampa | gratis |
| `npm run tools:ptc -- estimate [--model=claude-haiku-5-5]` | `countTokens` y proyección de los 3 modos | gratis |
| `npm run tools:ptc -- run --mode=ptc\|classic\|seq [--cache] [--model=…] [--budget=1]` | La pregunta en el modo elegido | ptc $0.024 · classic $0.21 · seq+caché $0.40 · seq Haiku $0.17 |
| `npm run tools:cache -- estimate` | Tokens de las 14 herramientas y costo esperado | gratis |
| `npm run tools:cache -- run [--conds=none,tools,auto] [--ttl=1h]` | 8 preguntas por condición | ~$0.20 |
| `npm run tools:cache -- probe` | Mínimo de prefijo y efecto de editar una herramienta | ~$0.03 |

Gasto de la lección: **~$1.04**.

## Para recordar

- [ ] Cada solicitud reenvía todo: imprime `usage` y averigua qué parte crece antes de optimizar.
- [ ] **Resultados acumulados** → llamada programática. **Prefijo repetido** → caché.
- [ ] PTC: herramienta de código, `allowed_callers`, reenviar `container` (obligatorio con llamadas pendientes) y describir la forma del resultado.
- [ ] La respuesta a llamadas programáticas lleva **solo** `tool_result`. Los resultados no se facturan como tokens; la herramienta de código suma unos 3.7K tokens fijos.
- [ ] PTC es para llamadas independientes. Si Claude tiene que pensar entre una llamada y otra, usa el bucle clásico.
- [ ] La caché abarata, no achica: los tokens son los mismos, pero en Sonnet 5.5 se leen a 0.05×.
- [ ] Punto de caché en la **última herramienta** para preguntas sueltas; **caché automática** para conversaciones que crecen. Al revés, la caché automática salió +25 %.
- [ ] Prefijo menor que el mínimo (512 en Sonnet 5.5) = sin caché y sin error. Total real = `input` + `cache_read` + `cache_creation`.
- [ ] Editar cualquier herramienta invalida toda la caché: mantén las definiciones estables y en orden fijo.
