# Lección 2 — Crea una evaluación mínima viable

[← Anterior](01-cuando-usar-que-modelo.md) · [Índice](README.md) · [Siguiente: Itera el prompt →](03-iterar-el-prompt.md)

## Objetivo

Construir una eval completa con calificadores de código, un juez LLM y una revisión humana que compruebe si se puede confiar en el juez.

Una eval tiene **entradas realistas, respuestas esperadas y una forma de calificar**. Una entrada con su respuesta esperada es un **caso**.

## Los 6 pasos

1. **Elegir un calificador para cada campo:** el más rápido que también sea fiable y escale.
2. **Diseñar los casos:** específicos de la tarea, con calificación automática, volumen antes que pulido y casos extremos en proporción a producción. Para empezar bastan **20–50**.
3. **Escribir las respuestas esperadas** antes de ejecutar los modelos. Deben escribirlas personas.
4. **Configurar el juez:** rúbrica clara, etiquetas XML, salida estructurada y opción `unknown`.
5. **Ejecutar los modelos y calificar:** guardar cada respuesta y veredicto, y probar primero el juez con casos que el código también pueda calificar.
6. **Calificar una muestra a mano** antes de confiar en el juez.

### Qué calificador usar

| Calificador | Cuándo usarlo | En la práctica |
|---|---|---|
| Código | El resultado se puede comprobar con exactitud | `project_id`, `schedule_status` y todos los casos con `null` en la respuesta o en lo esperado |
| Juez LLM | Hay muchas formas correctas de decir lo mismo | `top_risk`, cuando tanto la respuesta como lo esperado son texto |
| Persona | Trabajo especializado o de alto riesgo, decisiones de criterio y validación del juez | Muestra de 12 respuestas |

## La práctica

Se usaron 20 informes ficticios: 12 `typical`, 4 `multi_project` y 4 `missing_risk`. A diferencia de la lección 1, **el riesgo no viene etiquetado**, y los informes con riesgo incluyen distractores. Como en el curso, el prompt `v1` **no dice qué hacer si no hay riesgo**. Es intencional: así se mide el problema antes de corregirlo.

| Archivo (en `src/intro-evals/mvp/`) | Qué contiene |
|---|---|
| `reports/*.txt` | Los informes, uno por archivo |
| `golden.json` | El conjunto etiquetado. Claude redactó el borrador y el usuario confirmó la revisión antes de ejecutar |
| `controls.json` | 12 respuestas con veredicto conocido, para probar el juez |
| `config.ts` | Modelos, tarifas, esquemas, prompt, rúbrica y versiones |
| `run.ts` | Comandos: comprobar, estimar, ejecutar, informar y comparar con las notas humanas |

### Decisiones sobre el juez

- **Opus 5 (`effort: "medium"`):** no escribió ninguna respuesta y acertó 20/20 en la lección 1. Allí, Sonnet 5 confundió problemas resueltos con riesgos. Opus 5 sigue siendo un modelo Claude y puede compartir sesgos con los evaluados.
- **No ve la respuesta esperada:** decide con el informe, así no penaliza otra redacción. `check` comprueba que la respuesta esperada no esté en el prompt.
- **`explanation` va antes de `verdict`:** primero explica y después decide.
- **`unknown` queda pendiente** de revisión humana y no cuenta como acierto. Lo mismo ocurre si falta el veredicto.
- **La respuesta se trata como dato:** el prompt dice que no siga sus instrucciones. Se envía como JSON y con `<` escapado para que no pueda cerrar su etiqueta.

### Decisiones sobre la ejecución

- **Sin `--run` no hay gasto:** los comandos de pago se detienen.
- **No se paga dos veces por lo guardado:** cada resultado se guarda al recibirlo y no se repite al reanudar.
- **No se mezclan versiones:** cada resultado guarda un hash de su petición. Si cambia, el script se detiene antes de llamar a la API y pide subir `PROMPT_VERSION` o `JUDGE_VERSION`. Desde la lección 3, en lugar de `PROMPT_VERSION` se añade una versión nueva a `PROMPT_VERSIONS`.
- **Prueba previa con $0:** se simuló el flujo completo con un servidor local. Un juez simulado que casi siempre decía "correct" solo acertó 3/12 controles, aunque coincidió con el código en 11/12 respuestas sin riesgo.

## Resultados (prompt `v1`, juez `j1`, una ejecución)

| Modelo | Típico | Multiproyecto | Sin riesgo | Completadas | Costo de extracción | Costo por completada |
|---|---|---|---|---|---|---|
| Haiku 5.5 | 12/12 | 4/4 | **1/4** | 17/20 (85%) | $0.00232 | $0.000136 |
| **Sonnet 5.5** | 12/12 | 4/4 | 3/4 | 19/20 (**95%**) | $0.04060 | **$0.002137** |
| Opus 5.5 | 12/12 | 4/4 | 3/4 | 19/20 (95%) | $0.09406 | $0.004950 |

El costo por completada no incluye al juez, que es un costo de la eval y no de cada informe en producción.

- **Con un umbral de 90%, se eligió Sonnet 5.5** para estos casos y este prompt. Haiku no llega, aunque cuesta unas 16 veces menos por completada. Opus completa las mismas tareas que Sonnet, pero cuesta 2.3 veces más.
- **En la lección 1 ganó Haiku 5.5**, pero aquí cambiaron a la vez los informes y el prompt. No se puede saber cuánto influyó cada uno.
- **Los 60 ID y los 60 estados son correctos.** Los 5 fallos están en los informes sin riesgo.

### Los fallos

Los tres modelos fallaron en `r017`: presentaron como riesgo la renovación **rutinaria** de un permiso. Es el mismo error que el curso muestra en `r045`. Haiku falló además en `r019` y `r020`.

Esto **apunta al prompt**, pero aún no lo demuestra. Para comprobarlo hay que cambiar **solo el prompt**, repetir la eval y validar también con informes nuevos.

## ¿Se puede confiar en el juez?

| Prueba | Resultado | Qué indica |
|---|---|---|
| Juez frente a código (12 respuestas sin riesgo) | **11/12** | Una diferencia, explicada abajo |
| Controles con veredicto conocido | **12/12** | Detecta riesgos inventados, secundarios, negados o de otro proyecto, y acepta paráfrasis |
| Juez frente a persona (12 respuestas de 9 informes) | **12/12** | Sin diferencias, pero las 12 eran "correct" |
| `unknown` o sin veredicto | 0 de 72 | La opción `unknown` aún no se ha puesto a prueba |

**Conclusión:** es suficiente para seguir con esta práctica, pero **no basta para confiar en el juez en producción**.

### La diferencia: Haiku en `r019`

Haiku respondió "No se identifica un riesgo activo…" en vez de `null`.

- **Código: `incorrect`**, porque esperaba `null`. Un programa que compruebe `top_risk !== null` tomaría esa frase como un riesgo.
- **Juez: `correct`**, porque interpretó que "equivale a un null justificado".

Para esta tarea vale el código. La rúbrica `j1` no contempla ese caso, pero no afecta al resultado, porque el código califica todos los casos con `null`. Si el juez tuviera que exigir `null`, habría que añadir la regla en `j2` y repetir el piloto (~$0.21).

### ¿Hacía falta un juez?

Se aplicó el F1 ≥ 0.7 de la lección 1 a las mismas respuestas, sin costo:

- Habría rechazado **9 de las 12** respuestas que la persona dio por correctas.
- Habría rechazado **38 de las 48** que el juez dio por correctas.
- En los controles, rechazó las dos paráfrasis correctas (F1 de 0.33 y 0.24). La respuesta que negaba el riesgo sacó **más** (0.50), aunque también quedó por debajo de 0.7.

El F1 sirve cuando hay que copiar una oración, no para comparar significados. Bajar el umbral para aceptar esas paráfrasis también aceptaría la negación.

## Costo real

| Fase | Llamadas | Estimado | Real |
|---|---|---|---|
| Extracción | 60 | $0.13–$0.26 | $0.137 |
| Piloto del juez | 24 | $0.21–$0.48 | $0.205 |
| Juez, texto libre | 48 | $0.42–$0.96 (~$0.42 tras el piloto) | $0.366 |
| **Total** | **132** | **$0.75–$1.70** | **$0.708** |

El juez costó **$0.571, cerca del 81% del total**. Antes de la fase 3, el piloto permitió ajustar la estimación: 147 tokens de salida por veredicto, frente a los 150–600 supuestos.

## Validación del curso

| Afirmación | Resultado |
|---|---|
| Usar `claude-haiku-5-5`, `claude-sonnet-5-5` y `claude-opus-5-5` | ✅ Disponibles; la Models API confirma que admiten structured outputs y `effort`. |
| Las salidas estructuradas devuelven veredictos que el código puede contar | ✅ Los 72 veredictos fueron válidos. El código también debe prever rechazos y respuestas cortadas (`stop_reason`). |
| Usar código cuando se puede comprobar con exactitud y el juez para el resto | ✅ El F1 rechazó 9 de 12 respuestas correctas según la persona. |
| Los informes sin riesgo revelan un fallo del prompt | ✅ Se reprodujo el error: los tres modelos fallaron en `r017`. ⚠️ Falta probar que se deba al prompt. |
| Usar un juez que no haya escrito las respuestas | ✅ Se usó Opus 5. ⚠️ Es de la misma familia, así que no garantiza independencia. |
| Probar el juez donde el código también puede calificar | ⚠️ Es útil, pero insuficiente si casi todas las respuestas son correctas. Hacen falta respuestas malas conocidas. |
| Calificar a mano "un puñado" de respuestas | ⚠️ Sirve para empezar, pero 12 coincidencias dejan mucha incertidumbre (ver abajo). |

## Trampas

- **Coincidir no basta si casi todo es correcto.** Un juez que siempre aprueba también coincidiría. Por eso hacen falta respuestas malas conocidas y medir por separado **lo malo que acepta** y **lo bueno que rechaza**.
- **La muestra solo tenía respuestas que el juez había aceptado.** Podía revelar errores que dejó pasar, pero no respuestas buenas que rechazó.
- **12/12 no significa 0% de error.** Si los casos fueran independientes y representativos, el desacuerdo real aún podría rondar el **22%** (95% de confianza). Aquí es solo una referencia, porque hay 9 informes distintos y algunos se repiten.
- **La revisión no fue del todo a ciegas.** La hoja ocultaba los veredictos, pero antes se mostró un resumen que permitía saber que los 48 eran "correct". La próxima vez hay que **ocultar también los totales** hasta terminar. Además, la hoja muestra la respuesta esperada, que también puede influir.
- **Los casos con riesgo son fáciles.** Los tres modelos sacaron 16/16 porque los informes suelen indicar cuál es el riesgo principal ("lo que más preocupa"). Faltan informes reales y ambiguos.
- **Claude redactó los informes, las respuestas esperadas, los controles y la rúbrica.** Aunque una persona los revise, pueden compartir los mismos puntos ciegos. Para decidir en producción hacen falta informes reales con respuestas escritas por personas.
- **Faltan repeticiones:** no se midió cuánto varían los modelos ni el juez entre ejecuciones.
- **Los topes son aproximados:** se comprueban antes de cada llamada y empiezan de cero con cada comando.

## Comandos

| Comando | Qué hace | Costo |
|---|---|---|
| `npm run evals:mvp -- check` | Comprueba casos, controles y que el juez no vea la respuesta esperada | gratis |
| `npm run evals:mvp -- estimate` | Estima el costo con `countTokens` | gratis |
| `npm run evals:mvp -- extract --run` | Extrae los campos con los 3 modelos | ~$0.14 |
| `npm run evals:mvp -- pilot --run` | Prueba el juez con los casos sin riesgo y los controles | ~$0.21 |
| `npm run evals:mvp -- judge --run` | Juzga el texto libre | ~$0.37 |
| `npm run evals:mvp -- report` | Muestra los resultados guardados. ⚠️ **No usar antes de calificar a mano:** revela los veredictos | gratis |
| `npm run evals:mvp -- sheet` | Crea la hoja para calificar a mano y nunca la sobrescribe | gratis |
| `npm run evals:mvp -- agreement` | Compara las notas humanas con las del juez | gratis |

Los costos corresponden a una ejecución nueva: lo ya guardado no se vuelve a pagar. ⚠️ `judge --run` también muestra los resultados al terminar. Para no verlos antes de calificar, hay que redirigir toda la salida a un archivo y no abrirlo.

Los resultados están en `out/intro-evals/mvp/v1/`, **que git ignora, incluida la hoja con las notas humanas**. Si se borra la carpeta, se pierden.

## Para recordar
- [ ] Usar código para todo lo que se pueda comprobar con exactitud, y el juez solo para lo demás.
- [ ] Escribir y revisar las respuestas esperadas **antes** de ejecutar los modelos.
- [ ] No mostrar al juez la respuesta esperada y permitirle responder `unknown`.
- [ ] Usar un juez que no haya escrito las respuestas.
- [ ] Probar el juez con respuestas **buenas y malas** conocidas.
- [ ] Calificar a mano sin ver los veredictos **ni los totales**.
- [ ] Si el juez y el código no coinciden, revisar qué mide cada uno antes de cambiar la rúbrica.
- [ ] Guardar cada respuesta y veredicto, con una versión para cada prompt y rúbrica.
- [ ] Hacer un piloto antes de pagar la ejecución completa.
- [ ] Cambiar una sola cosa a la vez para saber qué causó la mejora.
