# Lección 4 — Llamadas a herramientas con streaming: no más spinners congelados

[← Anterior](03-llamadas-paralelas.md) · [Índice](README.md) · [Siguiente →](05-ejecucion-de-codigo.md)

## Objetivo

Con `messages.create`, tu código ve la respuesta **solo cuando está terminada**. Mientras Claude elige una herramienta, tu código la ejecuta y Claude escribe la respuesta, la pantalla solo puede decir "pensando...".

Con **streaming**, la respuesta llega **por partes**. Apenas Claude elige la herramienta, la pantalla puede decir "Buscando proyecto...".

## Cómo llega una llamada a herramienta por streaming

La respuesta llega como **eventos enviados por el servidor** (SSE), mensajes JSON pequeños que tienen cada uno un `type`. Cada **bloque** de contenido (texto, `tool_use`, `thinking`) llega igual: un evento lo abre, varios lo llenan y uno lo cierra.

| Evento | Qué trae |
|---|---|
| `content_block_start` | El tipo de bloque. Si es `tool_use`: **el nombre de la herramienta** y su `id`, con `input: {}` |
| `content_block_delta` con `input_json_delta` | Un pedazo de la entrada como texto JSON (`partial_json`), cortado en cualquier parte |
| `content_block_stop` | El bloque terminó |

Es como cuando alguien te dicta un teléfono: primero te dice de quién es, luego te lo dicta en pedazos y al final te avisa que terminó.

## El cambio en el bucle

1. Cambia `client.messages.create(...)` por `client.messages.stream(...)`.
2. En `content_block_start` de un `tool_use`, muestra la herramienta con palabras que el usuario entienda: un diccionario `STATUS` del tipo `{ find_project: "Buscando proyecto..." }`.
3. Al final, `await stream.finalMessage()` (en Python, `get_final_message()`) devuelve **el mismo objeto `Message`** que `create`. El resto del bucle no cambia.

```ts
const stream = client.messages.stream(params);
for await (const ev of stream) {
  if (ev.type === "content_block_start" && ev.content_block.type === "tool_use") onStatus(STATUS[ev.content_block.name]);
}
const msg = await stream.finalMessage(); // same as messages.create
```

## Práctica

`src/tool-use/l4/stream.ts`. Un empleado pregunta *"¿Cuál es el estado del trabajo de la estación de bombeo?"*. Como no da el número de trabajo, Claude encadena dos herramientas: `find_project` y luego `lookup_project_status`, de 1.5 s cada una. Una "pantalla" imprime cada cambio de la línea de estado con el tiempo desde que se hizo la pregunta.

Modelo: **`claude-sonnet-5-5`** (el curso usa `claude-sonnet-5`).

### Resultados (2026-12-16, ×2 cada modo)

```
blocking               stream
[0.0 s] pensando...    [0.8 s] Buscando proyecto...
[7.5 s] ✔ respuesta    [3.2 s] Consultando el estado del proyecto...
                       [6.4 s] Escribiendo respuesta...
                       [6.4 s] ✔ respuesta
```

| Modo | Primera señal útil | Respuesta completa |
|---|---|---|
| `blocking` (`create`) | 7.5 · 6.5 s | 7.5 · 6.5 s |
| `stream` (lo de la lección) | **0.8 · 0.7 s** | 6.4 · 6.6 s |
| `stream-thinking` (además, "Pensando..." si se abre un bloque `thinking`) | 1.0 · 1.5 s | 8.7 · 7.9 s |

- **El streaming no acelera la respuesta.** Tarda lo mismo: ~6.5 s en total. Lo que cambia es **lo que ve el usuario**: en **menos de 1 s** ya sabe qué está pasando, en vez de mirar un spinner 7 s.
- El nombre de la herramienta llegó a los ~0.8 s: Claude decide rápido qué usar.
- La diferencia de tiempo total entre modos es variación del modelo, no efecto del modo.

### Lo que esperaba y no pasó

- **"Pensando..." nunca apareció.** Supuse que Sonnet 5.5, con pensamiento adaptativo, abriría un bloque `thinking` antes de elegir la herramienta. En estas preguntas sencillas no pensó: fue directo al `tool_use`. Igual conviene manejar el bloque `thinking` (llega vacío con `display: "omitted"`). En preguntas difíciles sí aparece, y si no lo muestras la pantalla queda quieta.
- **`eager_input_streaming` no cambió la latencia.** La skill `claude-api` dice que sin este campo la API **guarda y valida cada parámetro** antes de emitirlo, y que eso deja un silencio en parámetros largos. Con un informe de ~250 palabras como parámetro:

| `eager_input_streaming` | Silencio entre abrir el bloque y el 1.er fragmento | Fragmentos | Entrada válida |
|---|---|---|---|
| apagado | 0.0 s · 0.0 s | 250 · 254 | ✅ ✅ |
| encendido | 0.0 s · 0.0 s | 153 · 128 | ✅ ✅ |

  No hubo silencio en ningún caso. Con `eager`, los fragmentos llegaron **más largos** (la mitad de eventos), como dice la documentación. Puede que el efecto aparezca con parámetros mucho más largos (la skill habla de miles de tokens), pero con 250 palabras no se nota. Con `eager` activado, la API **ya no valida** la entrada: hay que validarla con Zod antes de ejecutar la herramienta, y aquí se validó bien en las 4 corridas.

### Validación contra la API actual

| Afirmación de la lección | Hoy (Sonnet 5.5) | |
|---|---|---|
| El nombre llega en `content_block_start`, antes de la entrada | Sí, con `input: {}` | ✅ |
| La entrada llega en partes (`input_json_delta`) | Sí, 128–254 fragmentos para un informe de 250 palabras | ✅ |
| `finalMessage()` devuelve lo mismo que `create`, y el bucle no cambia | Sí: el mismo bucle de las lecciones 1–3 funcionó sin cambios | ✅ |
| Los modelos actuales pueden agregar bloques `thinking`, que el código ignora | En estas preguntas no apareció ninguno | ⚠️ |
| — `eager_input_streaming` (no está en la lección; la skill lo activa por defecto con streaming) | Sin silencio con o sin él; con él, fragmentos más largos y sin validación del servidor | ⚠️ |

### Comandos

| Comando | Qué hace | Costo |
|---|---|---|
| `npm run tools:stream -- estimate` | Tokens de entrada de la primera solicitud | gratis |
| `npm run tools:stream -- compare --run` | `blocking` vs. `stream` vs. `stream-thinking`, ×2 (`--reps=N`), tope de $1 | ~$0.04 |
| `npm run tools:stream -- eager --run` | Parámetro largo con y sin `eager_input_streaming`, ×2 | ~$0.05 |

Los resultados de `eager` quedan en `out/tool-use/l4-eager.json`.

## Para recordar

- [ ] El streaming no acelera la respuesta: mejora **lo que ve el usuario mientras espera** (0.7 s contra 7 s para la primera señal).
- [ ] El nombre de la herramienta llega en `content_block_start`, antes de su entrada. Tradúcelo a palabras del usuario (`STATUS`).
- [ ] `stream.finalMessage()` devuelve el mismo `Message` que `create`; el resto del bucle no cambia.
- [ ] Maneja también los bloques `thinking`: llegan vacíos por defecto en los modelos 5.x y pueden dejar la pantalla quieta.
- [ ] `eager_input_streaming: true` manda la entrada sin que la API la guarde primero, pero **sin validarla**: valida con Zod antes de ejecutar, y revisa `stop_reason` (`max_tokens`, `refusal`).
- [ ] La entrada parcial (`partial_json`) no es JSON válido hasta el final: no la parsees a mano a mitad del stream.
