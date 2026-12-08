# Lección 1 — Cuándo usar qué modelo

[Índice](README.md) · [Siguiente: Evaluación mínima viable →](02-evaluacion-minima-viable.md)

## Objetivo

Elegir un modelo con datos propios: primero se descartan los que no llegan a la precisión necesaria y después se elige el más barato **por tarea completada**.

## El método en 5 pasos

1. **Fijar el umbral de precisión** antes de mirar precios, según lo que cuesta un error.
2. **Puntuar cada modelo** con los mismos casos y el mismo prompt, y separar los resultados por tipo de caso.
3. **Calcular el costo de cada llamada** con los tokens de `usage`, no a partir del texto.
4. **Calcular el costo por tarea completada.**
5. **Elegir el más barato entre los que superan el umbral.** Repetir la eval si cambian el prompt o los casos.

### Cómo se fija el umbral

Ejemplo del curso (Meridian): cada error exige unos 5 minutos de revisión y el equipo puede absorber 5 revisiones al mes. Como 5 de 50 informes es un 10% de error, el umbral es **90%**. Cuanto más cuesta un error, más alto debe ser el umbral.

### Fórmulas

```
costo de llamada    = (tokens entrada × tarifa entrada + tokens salida × tarifa salida) / 1 000 000
costo de ejecución  = suma de todas las llamadas (también las que fallan)
costo por completada = costo de ejecución / tareas completadas
```

Se divide entre tareas **completadas** porque las respuestas incorrectas también se cobran. Si se usa caché, hay que sumar además sus tokens, que tienen otras tarifas. Esta práctica no la usa.

## La práctica

La lección no incluye los 50 informes ni el script de Meridian. Se usaron **20 informes ficticios** con la misma proporción: 12 típicos, 4 multiproyecto y 4 sin riesgo. A los tres modelos del curso se sumó la generación 5.5.

| Archivo | Qué hace |
|---|---|
| `src/intro-evals/cases.ts` | Casos, respuestas esperadas y esquema de salida (Zod) |
| `src/intro-evals/grader.ts` | Calificador con código, sin modelo juez |
| `src/intro-evals/chooseModel.ts` | Estimación, ejecución, tablas y elección |

### Cómo se califica

- `project_id` y `schedule_status`: coincidencia exacta.
- `main_risk`: palabras en común (F1 ≥ 0.7), para aceptar ligeros cambios de redacción. `null` solo coincide con `null`.
- La tarea se completa solo si **los tres campos** son correctos.

⚠️ Comparar palabras no es entender el significado: una negación cambia el sentido, pero casi no cambia el F1. Conviene leer una muestra de las respuestas.

### Decisiones

- **Probar primero el calificador, gratis:** debe aceptar las respuestas de referencia y rechazar las incorrectas.
- **Hacer un piloto:** la estimación inicial era de $0.60, con 300 tokens de salida por caso. El piloto midió entre 36 y 80, y la ejecución completa costó $0.28.
- **Fijar el formato con structured outputs:** así se evalúa la extracción y no el formato. El esquema no garantiza que los datos sean correctos.
- **No usar *fallbacks*:** podría responder otro modelo y contaminar la comparación.
- **Separar los fallos:** una respuesta cortada o rechazada se cobra y cuenta como fallo. Un error de API detiene las llamadas de ese modelo y, al terminar los demás, no se elige ganador.
- **Limitar el gasto:** no se inician llamadas nuevas al llegar a $0.60. Es un tope aproximado, porque las que están en curso pueden superarlo un poco.

## Resultados (2026-11-28, una ejecución, tarifas estándar)

| Modelo | Típico | Multiproyecto | Sin riesgo | General | Costo de ejecución | Costo por completada |
|---|---|---|---|---|---|---|
| Haiku 4.5 | 100% | 100% | **50%** | 18/20 (90%) | $0.01430 | $0.000795 |
| Sonnet 5 | 100% | 100% | **50%** | 18/20 (90%) | $0.04246 | $0.002359 |
| Opus 5 | 100% | 100% | 100% | 20/20 | $0.10662 | $0.005331 |
| **Haiku 5.5** | 100% | 100% | 100% | **20/20** | $0.00187 | **$0.000093** |
| Sonnet 5.5 | 100% | 100% | 100% | 20/20 | $0.03815 | $0.001907 |
| Opus 5.5 | 100% | 100% | 100% | 20/20 | $0.07763 | $0.003882 |

- **Elegido con estos casos: Haiku 5.5.** Por tarea completada cuesta unas 8.5 veces menos que Haiku 4.5, 20 veces menos que Sonnet 5.5 y 42 veces menos que Opus 5.5.
- **Solo entre los tres del curso, ganaría Haiku 4.5**, justo en el 90%: con un fallo más quedaría fuera. Meridian eligió Sonnet 5, pero con otros casos y otro prompt, así que los resultados no se contradicen.
- **Gasto total:** $0.308 ($0.027 del piloto y $0.281 de la ejecución completa).

### Qué enseñaron los fallos

Los 4 fallos fueron en los **mismos 2 informes** (`r02` y `r04`), con Haiku 4.5 y Sonnet 5. Ambos tomaron la **causa pasada** de un retraso como riesgo actual. En `r04` respondieron "el transformador llegó tarde", aunque ya estaba instalado y probado; lo esperado era `null`.

- El prompt pide `null` si no hay riesgo, pero **no aclara que un problema resuelto no es un riesgo**. Conviene corregir esa ambigüedad antes de descartar modelos. Aún no se ha probado si eso elimina los fallos.
- El 90% general ocultaba un **50%** en los informes sin riesgo.

## Validación del curso contra la API actual

| Afirmación | Resultado |
|---|---|
| Tarifas de Haiku 4.5, Sonnet 5 y Opus 5 | ✅ Siguen vigentes. Los $2/$10 de Sonnet 5 eran un precio introductorio y quedaron como estándar. |
| Cálculos de las tablas de costo | ✅ Correctos con el redondeo mostrado. |
| El tokenizador nuevo (Claude 4.7 en adelante) genera ~30% más tokens | ✅ Se midió ~27% en la petición completa: 502 → 636 por caso (Haiku 4.5 → Sonnet 5 y Opus 5). |
| Batch API cuesta 50% menos en entrada y salida | ✅ Confirmado en la documentación. **No se ejecutó.** |
| Comparar Haiku 4.5, Sonnet 5 y Opus 5 | ⚠️ Siguen disponibles, pero falta la generación 5.5, que aquí cambia el ganador. |
| Lo único que cambia es el modelo | ⚠️ También cambian los valores por defecto de pensamiento y `effort`. Haiku 4.5 no piensa por defecto; los otros cinco pueden hacerlo, y se cobra como salida (en Sonnet 5, 28 de 85 tokens por caso). |
| Un error de $1,000 sube el umbral a 100% | ⚠️ Acertar todos los casos de una eval no demuestra un 100% real (ver abajo). |

Tarifas de los modelos 5.5 (entrada/salida por millón de tokens): Haiku $0.10/$0.50 para prompts de hasta 100 000 tokens ($0.50/$2.50 si los superan), Sonnet $2/$10 y Opus $4/$20. Fuente: [página de precios](https://platform.claude.com/docs/en/about-claude/pricing).

## Trampas

- **Cero fallos no significa cero errores.** Con `n` aciertos de `n`, la regla aproximada **3/n** da el límite superior del error real con 95% de confianza. Supone casos independientes y representativos del uso real.
  - 50/50: el error aún podría rondar el 6%.
  - 20/20: ~14% con el cálculo exacto (3/n da 15%). Por eso no queda demostrado que Haiku 5.5 supere el 90% en uso real.
- **Los grupos pequeños dan resultados inestables.** Con 4 informes sin riesgo, cada uno mueve su resultado 25 puntos.
- **Los casos fáciles no distinguen modelos.** Los seis sacaron 100% en típicos y multiproyecto. Faltan informes reales, casos más difíciles y varias ejecuciones.
- **El costo por completada no incluye corregir los errores.** Con un costo supuesto de $30/hora, 5 minutos de revisión cuestan $2.50, mucho más que cualquiera de estas llamadas.
- **No mezclar tarifas batch y estándar** en una misma comparación.
- **La latencia se mide aparte.** Los promedios (1.3–2.1 s por caso) son orientativos: hubo pocas llamadas y los seis modelos se probaron a la vez.
- **Un caso usado para ajustar el prompt ya no sirve como prueba independiente.** `r02` y `r04` ya mostraron el problema; para validar la corrección hacen falta informes sin riesgo nuevos.

## Comandos

| Comando | Costo |
|---|---|
| `npm run evals:choose -- --check` | Gratis: prueba el calificador |
| `npm run evals:choose -- --estimate` | Gratis: usa `countTokens` |
| `npm run evals:choose -- --pilot` | ~$0.03 |
| `npm run evals:choose` | ~$0.28 |

Las respuestas se guardan en `out/intro-evals/` (ignorado por git): `pilot.json` y `choose-model.json`. Cada ejecución reemplaza su archivo, así que **hay que copiar `choose-model.json` antes de repetir la eval** para conservar las respuestas de la línea base. Sirven para recalificar sin volver a pagar, aunque el script aún no tiene esa opción.

## Para recordar
- [ ] Fijar el umbral según el costo de un error, **antes** de mirar precios.
- [ ] Usar los mismos casos y el mismo prompt, y revisar los valores por defecto de cada modelo.
- [ ] Mirar los resultados por tipo de caso: el promedio puede ocultar un problema.
- [ ] Calcular el costo con `usage` y dividirlo entre las tareas **completadas**.
- [ ] Filtrar por precisión y después elegir por costo.
- [ ] Leer los fallos: pueden venir del prompt, del caso o del calificador, no solo del modelo.
- [ ] Recordar 3/n: pocos casos sin fallos no demuestran una precisión del 100%.
- [ ] Repetir la eval si cambian el prompt, los casos o los modelos disponibles.
