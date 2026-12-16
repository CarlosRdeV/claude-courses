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
| 5 | _(pendiente)_ | ⏳ | — | — |
| 6 | _(pendiente)_ | ⏳ | — | — |
| 7 | _(pendiente)_ | ⏳ | — | — |
| 8 | _(pendiente)_ | ⏳ | — | — |
| 9 | _(pendiente)_ | ⏳ | — | — |
| — | Cuestionario | ⏳ | — | — |

**Dónde me quedé:** lecciones 1–4 terminadas (L1–L2 en el PR #7; L3–L4 en la rama `curso-tool-use-l3-l4`). L1: la eval de selección de herramientas dio `lite` 20/30 → `full` 30/30 con Sonnet 5.5; los `input_examples` enseñan la forma pero no las reglas. L2 (Haiku 5.5): esquema a mano → 100/100 rechazadas, aun con `strict`; esquema generado desde Zod → 0/100. L3: herramientas en paralelo, 15.6 → 9.4 s. L4: con streaming, la primera señal llega a los 0.7 s en vez de los 7 s; la respuesta tarda lo mismo; `eager_input_streaming` no cambió la latencia con 250 palabras. Modelos: Sonnet 5.5 / Haiku 5.5 en vez de los del curso. Gasto acumulado: **~$1.03** (L1 $0.71, L2 $0.08, L3 $0.15, L4 $0.09). Siguiente: lección 5.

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
| `npm run typecheck` | Revisión de tipos TypeScript | gratis |

## Ideas transversales y glosario

En el glosario global, que comparten todos los cursos: [../glosario.md](../glosario.md).
