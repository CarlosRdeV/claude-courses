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
| 4 | Evals en producción: CI, Batch y drift | ✅ Completada | [04-evals-en-produccion.md](04-evals-en-produccion.md) | `src/intro-evals/prod/`, `src/intro-evals/mvp/batch.ts`, `.github/workflows/smoke-eval.yml` |
| — | Quiz final | ✅ 11/12, insignia obtenida | — | — |

**Dónde me quedé:** 🎓 **curso terminado**: 4 lecciones y quiz final con 11/12 (insignia obtenida el 2026-12-09). Repaso **en pausa** desde el 2026-12-15: se repasaron las 4 lecciones y se hizo un repaso mixto con 5 preguntas. Queda pendiente una **reevaluación** sobre los 15 puntos abiertos de [repaso.md](repaso.md) (ver "Cómo retomar" ahí). Mientras tanto se empezó otro curso. El repositorio está en GitHub (https://github.com/CarlosRdeV/claude-courses, público) con el smoke eval en CI y `main` protegida por el ruleset `proteger-main`: **todo cambio va por PR** (~$0.06 por check, con la clave de CI; gratis si el PR solo cambia documentación). La clave de CI se borró después del curso: los PR que no son solo documentación quedan bloqueados hasta crear una nueva o usar la excepción del ruleset. El umbral del smoke eval se exige también por tipo de informe, porque con solo el total un PR malo pasó con 9/10. `v2` lleva 3 de 3 ejecuciones con 20/20 en los tres modelos; la #3 fue por Batch y costó la mitad. El drift simulado (2 noches) no mostró caídas; la alerta necesita al menos 5 noches. Gasto acumulado del curso: **~$2.96** (L1 $0.31, L2 $0.71, L3 $1.41, L4 ~$0.53). Los resultados están en `out/intro-evals/`, que git ignora.

**Repaso:** [repaso.md](repaso.md) reúne las ideas nuevas que salieron al repasar cada lección y los puntos por reforzar. Las fórmulas, con qué significa cada símbolo y ejemplos, están en [repaso-mixto.md](repaso-mixto.md).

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
| `npm run evals:smoke -- --run` | Smoke eval local, el mismo que corre en CI (lección 4) | ~$0.06 |
| `npm run evals:mvp -- batch --prompt=v2 --rep=3` | Solo calcula el costo máximo del batch (lección 4) | gratis |
| `npm run evals:mvp -- batch --prompt=v2 --rep=3 --budget=0.30 --run` | Envía la suite completa por Batch (lección 4) | ~$0.12 |
| `npm run evals:mvp -- batch --kind=judge --prompt=v2 --rep=3 --run` | Envía al juez por Batch y reutiliza veredictos (lección 4) | ~$0.05–$0.15 |
| `npm run evals:mvp -- collect` | Revisa y recoge los batches terminados (lección 4) | gratis |
| `npm run evals:drift -- serve --night=night-02 --run` | Simula el tráfico de una noche (lección 4) | < $0.01 |
| `npm run evals:drift -- nightly --night=night-02 --run` | Califica la muestra nocturna y compara con la línea base (lección 4) | ~$0.05–$0.08 |
| `npm run evals:drift -- labels` / `alert-demo` | Compara con lo esperado / muestra la regla de alerta (lección 4) | gratis |
| `npm run typecheck` | Revisión de tipos TypeScript | gratis |

## Ideas transversales y glosario

En el glosario global, que comparten todos los cursos: [../glosario.md](../glosario.md).
