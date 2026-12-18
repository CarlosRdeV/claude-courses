# Uso de herramientas con la Messages API — Índice de notas

[← Índice general](../../README.md)

Notas de estudio del curso, una por lección. Cada archivo resume conceptos, decisiones y "trampas" encontradas al hacer la práctica, para repasar sin volver a ejecutar nada.

**Objetivo del curso:** tomar un uso de herramientas que ya funciona y hacerlo **confiable**, **responsivo** y **más económico**; después, agregar las herramientas que proporciona Anthropic. 9 lecciones (~1.5 h) y un cuestionario con insignia.

**Base previa:** Platform 101, lecciones 3 (bucle de herramientas), 4 (Tool Runner) y 6 (herramientas del servidor): `src/platform-101/weatherAgent.ts`, `twoToolsAgent.ts`, `toolRunnerAgent.ts`, `serverTools.ts`.

## Progreso

| # | Lección | Estado | Notas | Código |
|---|---|---|---|---|
| 1 | Crear herramientas que Claude elige | ✅ Completada | [01-herramientas-que-claude-elige.md](01-herramientas-que-claude-elige.md) | `src/tool-use/l1/` |
| 2 | Uso estricto de herramientas | ✅ Completada | [02-uso-estricto.md](02-uso-estricto.md) | `src/tool-use/l2/` |
| 3 | Llamadas paralelas a herramientas | ✅ Completada | [03-llamadas-paralelas.md](03-llamadas-paralelas.md) | `src/tool-use/l3/` |
| 4 | Llamadas a herramientas con streaming | ✅ Completada | [04-streaming-de-herramientas.md](04-streaming-de-herramientas.md) | `src/tool-use/l4/` |
| 5 | Ejecución de código | ✅ Completada | [05-ejecucion-de-codigo.md](05-ejecucion-de-codigo.md) | `src/tool-use/l5/` |
| 6 | Búsqueda web | ✅ Completada | [06-busqueda-web.md](06-busqueda-web.md) | `src/tool-use/l6/` |
| 7 | Computer use | ✅ Completada | [07-computer-use.md](07-computer-use.md) | `src/tool-use/l7/` |
| 8 | Reducir el costo: llamada programática y caché | ✅ Completada | [08-reducir-costo.md](08-reducir-costo.md) | `src/tool-use/l8/` |
| 9 | _(pendiente)_ | ⏳ | — | — |
| — | Cuestionario | ⏳ | — | — |

**Dónde me quedé:** lecciones 1–8 terminadas (L1–L2 en el PR #7; L3–L4 en el PR #8; L5–L6 en el PR #9; L7–L8 en la rama `curso-tool-use-l7-l8`). L1: la eval de selección de herramientas dio `lite` 20/30 → `full` 30/30 con Sonnet 5.5; los `input_examples` enseñan la forma pero no las reglas. L2 (Haiku 5.5): esquema a mano → 100/100 rechazadas, aun con `strict`; esquema generado desde Zod → 0/100. L3: herramientas en paralelo, 15.6 → 9.4 s. L4: con streaming, la primera señal llega a los 0.7 s en vez de los 7 s; la respuesta tarda lo mismo; `eager_input_streaming` no cambió la latencia con 250 palabras. L5: ejecución de código sobre 12 CSV (Files API + `container_upload`): respuesta correcta en una sola llamada, unos $0.03, contra unos 1.79 M tokens si se pegaran los CSV; `20260120` y `20260521` dieron lo mismo. L6: búsqueda web con `allowed_domains`. Sonnet 5.5 no buscó hasta que el prompt lo exigió. El filtrado dinámico gastó unas 4 veces menos tokens por búsqueda, pero no devolvió citas; sin la lista de dominios aparecieron 20 sitios no oficiales. L7: computer use sobre PlotDesk (app Tk en Docker, `--network none`) con el toolset del SDK y `confirm`: 7 acciones como en el curso; la nota inyectada no funcionó; Claude llamó a `wait` aunque estaba deshabilitado, e implementarlo bajó de 5 a 4 turnos (−17 %); Haiku 5.5 lo hizo por $0.002. L8: 40 hojas de horas, 41 llamadas: bucle clásico de una llamada por solicitud = 42 solicitudes y 1.71 M tokens; con caché del historial, 88 % más barato; con llamadas en paralelo, 3 solicitudes ($0.21); con llamada programática, 3 solicitudes y 9.4K tokens ($0.024). Caché de 14 herramientas: −78 % con el punto en la última herramienta, pero la caché automática salió +25 % (con preguntas sueltas, todo fue escritura). Sonnet 5.5: lectura de caché a 0.05× y mínimo de 512 tokens. Modelos: Sonnet 5.5 / Haiku 5.5 en vez de los del curso. Gasto acumulado: **~$3.01** (L1 $0.71, L2 $0.08, L3 $0.15, L4 $0.09, L5 $0.07, L6 $0.69, L7 $0.18, L8 $1.04). Siguiente: lección 9.

## Comandos del curso

Prefijo npm: `tools:`. Código en `src/tool-use/`.

| Comando | Qué ejecuta | Costo aprox. |
|---|---|---|
| `npm run tools:pick -- check` | Lista los conjuntos de herramientas y las preguntas (lección 1) | gratis |
| `npm run tools:pick -- estimate --sets=lite,full,full-noex` | Cuenta los tokens de entrada con countTokens (lección 1) | gratis |
| `npm run tools:pick -- examples --run` | ¿Un `input_example` inválido da 400? (lección 1) | ~$0.01 |
| `npm run tools:pick -- run --run --sets=lite,full` | Eval de 30 preguntas: herramientas livianas vs. consolidadas, tope de $1 (lección 1) | ~$0.25 |
| `npm run tools:pick -- run --run --sets=full-noex` | El mismo conjunto consolidado sin `input_examples` (lección 1) | ~$0.12 |
| `npm run tools:pick -- report --sets=lite,full,full-noex` | Vuelve a calificar los resultados guardados (lección 1) | gratis |
| `npm run tools:pick -- run --run --cases=tricky --sets=bare,ex-only,full-noex,full` | Experimento 2×2: ¿ayudan los `input_examples`? 20 preguntas difíciles (lección 1) | ~$0.34 |
| `npm run tools:strict -- check` | Muestra solicitudes de sello y su resultado esperado (lección 2) | gratis |
| `npm run tools:strict -- probe --run` | Qué esquemas acepta `strict`: límites, topes, `additionalProperties` (lección 2) | < $0.01 |
| `npm run tools:strict -- maxlen --run` | ¿Se aplica `maxLength` con `strict`? (lección 2) | < $0.001 |
| `npm run tools:strict -- run --run` | 100 solicitudes: esquema a mano sin `strict` vs. generado con `strict`, tope de $0.50 (lección 2) | ~$0.04 |
| `npm run tools:strict -- run --run --modes=hand-strict,generated-loose` | Los extras: solo `strict` / solo el esquema generado (lección 2) | ~$0.04 |
| `npm run tools:strict -- report --modes=hand,generated,hand-strict,generated-loose` | Vuelve a calificar lo guardado (lección 2) | gratis |
| `npm run tools:parallel -- probe` | Qué acepta la API con resultados faltantes, partidos o con texto antes (lección 3) | gratis |
| `npm run tools:parallel -- crash` | `Promise.all` sin try/catch vs. `runTool` cuando falla una herramienta (lección 3) | gratis |
| `npm run tools:parallel -- timing --run` | Herramientas una tras otra vs. en paralelo, ×3 (lección 3) | ~$0.05 |
| `npm run tools:parallel -- error --run` | Falla el servicio de permisos: respuesta con `is_error` (lección 3) | ~$0.01 |
| `npm run tools:parallel -- split --run` | 4 verificaciones: resultados juntos vs. historial reescrito (lección 3) | ~$0.09 |
| `npm run tools:stream -- estimate` | Tokens de entrada de la primera solicitud (lección 4) | gratis |
| `npm run tools:stream -- compare --run` | Línea de estado: `blocking` vs. `stream` vs. `stream-thinking`, ×2 (lección 4) | ~$0.04 |
| `npm run tools:stream -- eager --run` | Parámetro largo con y sin `eager_input_streaming`, ×2 (lección 4) | ~$0.05 |
| `npm run tools:codeexec -- truth` | Genera los 12 CSV y muestra la respuesta correcta (lección 5) | gratis |
| `npm run tools:codeexec -- estimate` | `countTokens`: ejecución de código vs. pegar los CSV en el prompt (lección 5) | gratis |
| `npm run tools:codeexec -- run --tool=20260120` | Sube con la Files API, pregunta, maneja `pause_turn` y borra los archivos (`--tool=20260521`, `--effort`, `--keep`) (lección 5) | ~$0.03–0.04 |
| `npm run tools:websearch -- probe` | Formatos válidos de `allowed_domains` con `countTokens` (lección 6) | gratis |
| `npm run tools:websearch -- estimate` | Tokens de la primera llamada en los 4 modos (lección 6) | gratis |
| `npm run tools:websearch -- run --run --modes=course,new,basic,open` | Verifica 4 referencias con búsqueda web: versiones, sin filtrado y sin lista de dominios; tope de $1.50 (`--prompt=loose` para la versión sin la instrucción de buscar) (lección 6) | ~$0.62 |
| `npm run tools:computer -- build` | Construye la imagen Docker `plotdesk-desktop` (lección 7) | gratis |
| `npm run tools:computer -- shot [--inject]` | Captura de PlotDesk y prueba del backend sin Claude (lección 7) | gratis |
| `npm run tools:computer -- estimate` | `countTokens`: toolset + tarea, tokens por captura (lección 7) | gratis |
| `npm run tools:computer -- run --run` | Exporta el PDF con computer use (`--model=claude-haiku-5-5`, `--inject`, `--operator=auto\|all\|ask`, `--no-wait`) (lección 7) | ~$0.035 (Haiku ~$0.002) |
| `npm run tools:ptc -- truth` | Respuesta correcta y trampa del 70.0 % (lección 8) | gratis |
| `npm run tools:ptc -- estimate` | `countTokens` y proyección de `seq`, `classic` y `ptc` (lección 8) | gratis |
| `npm run tools:ptc -- run --mode=ptc\|classic\|seq` | Misma pregunta por modo (`--cache`, `--model=claude-haiku-5-5`, `--budget`) (lección 8) | ptc $0.024 · classic $0.21 · seq+caché $0.40 · seq Haiku $0.17 |
| `npm run tools:cache -- estimate` | Tokens de las 14 herramientas y costo esperado (lección 8) | gratis |
| `npm run tools:cache -- run` | 8 preguntas: sin caché, punto en la última herramienta y caché automática (lección 8) | ~$0.20 |
| `npm run tools:cache -- probe` | Mínimo de prefijo y efecto de editar una herramienta (lección 8) | ~$0.03 |
| `npm run typecheck` | Revisión de tipos TypeScript | gratis |

## Ideas transversales y glosario

En el glosario global, que comparten todos los cursos: [../glosario.md](../glosario.md).
