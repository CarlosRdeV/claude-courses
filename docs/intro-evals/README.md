# Introducción a las evaluaciones — Índice de notas

[← Índice general](../../README.md)

Notas de estudio del curso, una por lección. Cada archivo resume conceptos, decisiones y "trampas" encontradas al hacer la práctica, para repasar sin volver a ejecutar nada.

**Objetivo del curso:** crear una pequeña evaluación con datos propios para elegir un modelo de Claude (primero la precisión, después el costo), corregir la indicación (*prompt*) antes de actualizar el modelo y seguir verificando después del lanzamiento.

## Progreso

| # | Lección | Estado | Notas | Código |
|---|---|---|---|---|
| 1 | Cuándo usar qué modelo | ✅ Completada | [01-cuando-usar-que-modelo.md](01-cuando-usar-que-modelo.md) | `src/intro-evals/cases.ts`, `src/intro-evals/grader.ts`, `src/intro-evals/chooseModel.ts` |
| 2 | Crea una evaluación mínima viable | ✅ Completada | [02-evaluacion-minima-viable.md](02-evaluacion-minima-viable.md) | `src/intro-evals/mvp/` |
| 3 | Itera el prompt antes de actualizar el modelo | ✅ Completada | [03-iterar-el-prompt.md](03-iterar-el-prompt.md) | `src/intro-evals/mvp/` (prompt `v2`, informes `h01`–`h06`, `courseParser.ts`) |

**Dónde me quedé:** lección 3 terminada; falta recibir la lección 4. Con el prompt `v2` (cuándo devolver `null` + cita antes de responder), los tres modelos completaron **20/20 en dos ejecuciones**, sin empeorar ningún caso, y 6/6 en los informes de validación `h01`–`h06`. Se eligió **Haiku 5.5 + `v2`** ($0.000228 por tarea completada, unas 12 veces menos que Sonnet). Con `v1` había completado 17–18/20. `v2` aumentó un 70% el costo de Haiku por tarea completada, porque razona más. Pendiente: comprobar cuál de los dos cambios produjo la mejora y revisar a mano los veredictos del juez con `v2`. Gasto acumulado del curso: **$2.43** (L1 $0.31, L2 $0.71, L3 $1.41). Los resultados están en `out/intro-evals/mvp/v1/` y `v2/`, que git ignora; ahí también están las notas humanas de la lección 2.

## Comandos del curso

Prefijo npm: `evals:`. Código en `src/intro-evals/`.

| Comando | Qué ejecuta | Costo aprox. |
|---|---|---|
| `npm run evals:choose -- --check` | Prueba el calificador sin llamar a la API (lección 1) | gratis |
| `npm run evals:choose -- --estimate` | Estima el costo con countTokens (lección 1) | gratis |
| `npm run evals:choose -- --pilot` | Piloto: 2 casos en 6 modelos (lección 1) | ~$0.03 |
| `npm run evals:choose` | Eval completa: 20 casos en 6 modelos, tope aproximado de $0.60 (lección 1) | ~$0.28 |
| `npm run evals:mvp -- check` | Comprueba los casos y controles (lección 2) | gratis |
| `npm run evals:mvp -- estimate` | Estima el costo con countTokens (lección 2) | gratis |
| `npm run evals:mvp -- extract --run` | Extrae con `v1` en los 3 modelos, tope aproximado de $0.50 (lección 2) | ~$0.14 |
| `npm run evals:mvp -- pilot --run` | Prueba el juez, tope aproximado de $0.60 (lección 2) | ~$0.21 |
| `npm run evals:mvp -- judge --run` | Juzga el texto libre, tope aproximado de $1 (lección 2) | ~$0.37 |
| `npm run evals:mvp -- report` | Muestra los resultados guardados; no usar antes de calificar a mano (lección 2) | gratis |
| `npm run evals:mvp -- sheet` | Crea la hoja para calificar a mano (lección 2) | gratis |
| `npm run evals:mvp -- agreement` | Compara las notas humanas con las del juez (lección 2) | gratis |
| `npm run evals:mvp -- estimate --reps=v1:2,v2:2` | Estima varias ejecuciones; descuenta lo guardado y los veredictos reutilizables (lección 3) | gratis |
| `npm run evals:mvp -- extract --prompt=v2 --rep=1 --run` | Extrae con `v2` en los 26 informes y los 3 modelos (lección 3) | ~$0.25 |
| `npm run evals:mvp -- extract --prompt=v1 --rep=2 --run` | Segunda ejecución de `v1` (lección 3) | ~$0.18 |
| `npm run evals:mvp -- judge --prompt=v2 --rep=1 --run` | Juzga una ejecución y reutiliza los veredictos idénticos (lección 3) | ~$0.11–$0.45 |
| `npm run evals:mvp -- report --prompt=v2` | Resultados de todas las ejecuciones completas (lección 3) | gratis |
| `npm run evals:mvp -- compare` | Casos arreglados, empeorados e inestables, de `v1` a `v2` (lección 3) | gratis |
| `--budget=0.30` | Opción: baja el tope de un comando de pago (lección 3) | — |
| `npm run typecheck` | Revisión de tipos TypeScript | gratis |

## Ideas transversales y glosario

En el glosario global, que comparten todos los cursos: [../glosario.md](../glosario.md).
