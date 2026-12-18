# Lección 5 — Ejecución de código: Claude ejecuta el código que escribe

[← Anterior](04-streaming-de-herramientas.md) · [Índice](README.md) · [Siguiente →](06-busqueda-web.md)

## Objetivo

Algunas preguntas piden **hacer cálculos sobre muchos archivos**: 12 CSV, uno por estación de bombeo, con un año de lecturas de flujo, y la pregunta "¿alguna estación superó su capacidad de diseño? ¿Cuándo?".

Eso no se resuelve leyendo, sino con código. Con la **ejecución de código**, Claude escribe Python, lo ejecuta en un contenedor de Anthropic y responde a partir de lo que imprime.

## Herramienta de servidor: no escribes el ejecutor

Hasta la lección 4, cada herramienta tenía un controlador en mi código, que la ejecutaba y devolvía un `tool_result`. La ejecución de código es una **herramienta de servidor**: corre en la infraestructura de Anthropic.

- Se agrega con **una entrada** en `tools`, sin esquema.
- Mi código no ejecuta nada ni devuelve `tool_result`.
- El bucle de ejecutar código, leer la salida y volver a ejecutar ocurre **dentro de una sola llamada** a la API.

```ts
const TOOLS = [{ type: "code_execution_20260120", name: "code_execution" }];
```

La fecha al final de `type` es la **versión** de la herramienta. Cópiala de la referencia de herramientas; no la inventes.

## Llevar los archivos al contenedor

Los archivos están en mi máquina y el código de Claude corre en el contenedor. Se llevan en dos pasos:

1. **Subirlos con la Files API**, que devuelve un `file_id`.
2. **Poner un bloque `container_upload`** por cada archivo, en el mismo mensaje que la pregunta.

```ts
const files = await Promise.all(
  paths.map(async (p) => client.files.upload({ file: await toFile(fs.createReadStream(p), path.basename(p), { type: "text/csv" }) })),
);
const content = [
  { type: "text", text: QUESTION },
  ...files.map((f) => ({ type: "container_upload", file_id: f.id })),
];
```

En el contenedor, los archivos aparecen en **`$INPUT_DIR`**. Claude lo encontró por su cuenta; la documentación no lo dice.

## Leer la respuesta y `pause_turn`

Normalmente la respuesta llega terminada (`end_turn`). Su `content` mezcla:

| Bloque | Qué es |
|---|---|
| `server_tool_use` (`bash_code_execution`, `text_editor_code_execution`) | El comando o el código que Claude decidió ejecutar |
| `bash_code_execution_tool_result` | Lo que imprimió: `stdout`, `stderr`, `return_code` |
| `text` | La respuesta final, que llega **después** de las ejecuciones |

Si el turno es largo, la API puede **pausarlo** con `stop_reason: "pause_turn"`. En ese caso:

- Reenvía `msg.content` **sin cambios**, como mensaje del asistente, con las mismas `tools`. No agregues un mensaje "continúa": la API ve el `server_tool_use` pendiente y sigue sola.
- Manda también `container: <último container.id>`. Si no, la reanudación corre en un contenedor nuevo y se pierden los archivos.
- Pon un tope de reanudaciones (aquí 5) y de gasto.

```ts
for (let i = 0; ; i++) {
  msg = await client.beta.messages.create({ model, max_tokens: 16000, tools: TOOLS, messages, ...(containerId ? { container: containerId } : {}) });
  containerId = msg.container?.id ?? containerId; // a later response may omit it
  if (msg.stop_reason !== "pause_turn") break;
  messages.push({ role: "assistant", content: msg.content });
}
```

## La práctica

`src/tool-use/l5/` tiene dos archivos:

- `data.ts` genera 12 CSV deterministas: 8 760 filas cada uno (un año, una lectura por hora), 2.7 MB en total. También calcula la respuesta correcta a partir de los mismos archivos.
  - **Estación 7** (600 L/s): la supera el 14 de abril (5 h, pico 631) y el 22 de mayo (3 h, pico 618).
  - **Trampa:** la estación 3 llega a 700.0, que es **exactamente** su capacidad, sin superarla.
  - Ruido: algunas lecturas vacías al azar.
- `codeexec.ts` sube los archivos, hace la pregunta, maneja `pause_turn`, imprime el código y su salida, califica la respuesta y **borra los archivos** al final (borrar es gratis; usa `--keep` para conservarlos).

### Resultados (Sonnet 5.5, `effort: medium`)

| | `20260120` (versión del curso) | `20260521` (más nueva) |
|---|---|---|
| Ejecuciones de código | 3 | 2 |
| Tokens de entrada / salida | 15 248 / 841 | 10 767 / 638 |
| Costo / tiempo | $0.039 / 9.5 s | $0.028 / 8.4 s |
| Estación 7, abril y mayo | ✅ | ✅ |
| Estación 3: "la alcanzó pero no la superó" | ✅ | ✅ |

Lo que se vio:

- **Una sola llamada, `end_turn`.** Las 2 o 3 rondas de código ocurrieron dentro del servidor. No hubo `pause_turn`, pero el bucle queda listo para turnos largos.
- **Claude explora antes de calcular:** primero `ls` y `head`, después un script de pandas que recorre los 12 archivos y filtra `flow_lps > design_capacity_lps`. La cifra "8 horas" sale de la salida de ese filtro, no de un cálculo de cabeza.
- **Agregó algo que no le pedí:** avisó que cada archivo tiene de 12 a 23 lecturas vacías y que ahí podría haber un exceso sin registrar.
- **La diferencia entre las dos versiones es ruido:** el entorno de ejecución es el mismo. Con una ejecución de cada una no se puede atribuir la ronda de diferencia a la versión.
- **Trampa de mi calificador:** al principio marcó ❌ la primera ejecución porque la respuesta *nombraba* la estación 3, aunque fuera para descartarla. Ahora una oración que nombra otra estación solo cuenta como error si no tiene una negación.

### Por qué no pegar los CSV en el prompt

Medido con `countTokens`:

- Un solo CSV ocupa **149 009 tokens**.
- Los 12 ocuparían unos **1.79 M** tokens, que **no caben** en 1M de contexto y costarían unos $3.58 solo de entrada.
- Con ejecución de código, Claude solo lee lo que imprime su script: la pregunta costó unos **$0.03**.

### Costo de la herramienta

- **Tokens:** la herramienta agrega unos 2.9K tokens de prompt de sistema (la primera llamada son 2 960 tokens), y cada ronda vuelve a leer el contexto con la salida anterior. La mayor parte del costo es entrada.
- **Contenedor:** $0.05 por hora, después de 1 550 h gratis al mes por organización, con un mínimo de 5 minutos por ejecución. Es gratis cuando se usa junto con `web_search`/`web_fetch` (`_20260209` o posteriores).
- **Files API:** subir, listar y borrar es gratis; el contenido solo se cobra si entra al contexto como tokens.

### Validación contra la API actual

| Afirmación de la lección | Hoy | |
|---|---|---|
| `code_execution_20260120`, sin controlador ni `tool_result` | Funciona. Existe `code_execution_20260521`: mismo entorno, más un límite de 90 s por celda cuando la usa la llamada programática a herramientas. La documentación dice "usa la versión más nueva que soporte tu integración" | ⚠️ |
| Files API + `container_upload` | Funciona. La Files API **ya es GA**: `client.files.*`, sin header beta | ✅ |
| `pause_turn`: reenviar la respuesta como mensaje del asistente | Correcto. También hay que reenviar `container.id`; no apareció en estas ejecuciones | ✅ |
| Disponible en Claude API, AWS, Google Cloud (gestionado por Anthropic) y Foundry (alojado por Anthropic) | Sí. En Foundry alojado en Azure da 400 | ✅ |
| Respuesta "Estación 7, abril y mayo" | Igual con Sonnet 5.5, en las dos versiones | ✅ |
| — (la skill) "se pueden instalar paquetes con `pip install`" | La documentación dice que el contenedor **no tiene internet** | ❌ |

### Cambios de Sonnet 5 a Sonnet 5.5 en esta lección

Nada se rompe: las herramientas de servidor no usan `tool_choice` forzado ni desactivan el pensamiento.

- Usé `effort: "medium"`, porque los niveles se recalibraron y la skill recomienda `medium` para varios pasos con herramientas.
- El respaldo ante rechazos (`fallbacks: "default"`) sigue activado, como en las lecciones anteriores.

### Comandos

| Comando | Qué hace | Costo |
|---|---|---|
| `npm run tools:codeexec -- truth` | Genera los CSV y muestra la respuesta correcta | gratis |
| `npm run tools:codeexec -- estimate` | `countTokens`: con ejecución de código vs. pegando los CSV | gratis |
| `npm run tools:codeexec -- run --tool=20260120` | Sube, pregunta y borra, con la versión del curso (`--effort`, `--keep`) | ~$0.04 |
| `npm run tools:codeexec -- run --tool=20260521` | Lo mismo, con la versión más nueva | ~$0.03 |

Los resultados quedan en `out/tool-use/l5-claude-sonnet-5-5-<versión>-<effort>.json`.

## Para recordar

- [ ] La ejecución de código es una **herramienta de servidor**: una entrada en `tools`, sin controlador ni `tool_result`. El bucle de código ocurre dentro de una sola llamada.
- [ ] Los archivos se llevan en dos pasos: `client.files.upload` → `file_id` → un bloque `container_upload` por archivo, junto a la pregunta. En el contenedor quedan en `$INPUT_DIR`.
- [ ] Revisa `stop_reason`: con `pause_turn`, reenvía el contenido **sin cambios** y con el mismo `container`; no agregues "continúa" y pon un tope.
- [ ] Para datos grandes, el código gana por mucho: Claude solo lee lo que imprime (unos $0.03 contra unos $3.58, que además no cabían en el contexto).
- [ ] Copia la versión (`code_execution_YYYYMMDD`) de la referencia; hoy la más nueva es `20260521`.
- [ ] Los archivos subidos son visibles para toda la workspace y no se pueden descargar (solo los que genera Claude): bórralos al terminar y no aceptes `file_id` de usuarios.
- [ ] El contenedor no tiene internet: solo están las librerías preinstaladas (pandas, numpy…).
