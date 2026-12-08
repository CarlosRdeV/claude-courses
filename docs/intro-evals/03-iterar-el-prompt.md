# Lección 3 — Itera el prompt antes de actualizar el modelo

[← Anterior](02-evaluacion-minima-viable.md) · [Índice](README.md) · [Siguiente: Evals en producción →](04-evals-en-produccion.md)

## Objetivo

Cuando un modelo no llega al umbral de precisión, leer sus fallos y corregir el prompt **antes** de pagar por un modelo más grande. Después, repetir los mismos casos y comprobar que la corrección no rompe lo que ya funcionaba.

Una puntuación baja indica que hay demasiados fallos, pero no si la causa es el modelo o el prompt. Conviene revisar primero el prompt: cambiarlo es rápido y se puede probar enseguida, mientras que un modelo más grande encarece todas las solicitudes futuras.

## Los 5 pasos

1. **Leer los fallos y agruparlos** por tipo de informe y por campo. Si se concentran en un mismo tipo de informe y un mismo campo, probablemente tienen la misma causa.
2. **Elegir correcciones** para las respuestas no respaldadas.
3. **Escribir los cambios** en el prompt.
4. **Repetir los mismos casos** con los mismos modelos, dos o más veces.
5. **Revisar todas las columnas**, no solo la que se quería corregir. Después decidir si hace falta cambiar de modelo.

### Cinco formas de reducir las respuestas no respaldadas (alucinaciones)

| Técnica | Qué hace | ¿Se usó? |
|---|---|---|
| Permitir "no lo sé" | Indica qué devolver cuando el documento no contiene la respuesta (`null`) | ✅ |
| Citar antes de responder | Primero extrae la oración que respalda la respuesta y después responde | ✅ |
| Citar después de responder | Busca una cita para cada afirmación y retira las que no tengan respaldo | — |
| Pasada de verificación | Una segunda solicitud revisa la respuesta de la primera | — |
| Limitar el conocimiento externo | Responder solo con el documento, sin conocimiento del entrenamiento | — |

Las dos primeras son las que usa el curso, porque atacan justo el fallo encontrado y solo requieren una o dos líneas más en el prompt.

### Cuándo cambiar de modelo

1. Cambiar el prompt y repetir mientras la puntuación siga mejorando.
2. Cuando deje de mejorar por debajo del umbral, probar un `effort` más alto. Cuesta más tokens, así que hay que compararlo con el siguiente modelo.
3. Si aun así no alcanza el umbral, el modelo no tiene la capacidad necesaria: ese es el momento de cambiarlo.

## Paso 1 en la práctica: los fallos de `v1`

Los 5 fallos de la lección 2 estaban en los informes **sin riesgo** y en el campo `top_risk`: los modelos presentaron como riesgo un trámite rutinario o un problema ya resuelto. El prompt `v1` permitía `null`, pero **no decía cuándo usarlo**. Es la misma causa que encuentra el curso en `r045`.

## Pasos 2 y 3: el prompt `v2`

```diff
- top_risk: el principal riesgo del proyecto, en una oración.
+ risk_source: copia literal de la oración del informe que muestra el principal riesgo del proyecto.
+   Si ninguna oración muestra un riesgo que todavía pueda afectar al proyecto, usa null.
+ top_risk: el principal riesgo del proyecto, en una oración, basado solo en risk_source.
+   Si risk_source es null, usa null.
```

- **No se añadieron reglas de la rúbrica**, como "un problema resuelto no es un riesgo". Eso habría ajustado el prompt a los casos ya vistos.
- ⚠️ **La cita va en un campo JSON y no en `<source>…</source>`.** Con salida estructurada, la respuesta debe ser solo JSON, así que no puede empezar con una etiqueta. Por eso la cita va en `risk_source`, antes de `top_risk`. Ventaja: no hay que extraer el JSON del texto. Costo: además del prompt, cambia el esquema de salida.
- El parser del curso está traducido en `src/intro-evals/mvp/courseParser.ts`. Se probó sin llamar a la API: también funciona si el JSON viene dentro de un bloque de código.

### Informes de validación

Se añadieron **6 informes nuevos** (`h01`–`h06`) que no se usaron para encontrar el fallo, porque `r017` ya había servido para diagnosticarlo:

- **3 sin riesgo:** un problema resuelto, una inspección rutinaria y un informe sin ninguna preocupación.
- **3 con un riesgo real fácil de pasar por alto:** uno "poco probable", uno mezclado con un problema resuelto y uno de costo en un informe que dice "no anticipamos problemas".

Los tres últimos sirven para comprobar que `v2` **no descarta riesgos reales**.

## Paso 4: resultados (2 ejecuciones por prompt, 26 informes)

| Modelo | v1 #1 | v1 #2 | **v2 #1** | **v2 #2** | Costo por completada v1 → v2 |
|---|---|---|---|---|---|
| **Haiku 5.5** | 17/20 | 18/20 | **20/20** | **20/20** | $0.000136 → **$0.000228** |
| Sonnet 5.5 | 19/20 | 19/20 | 20/20 | 20/20 | $0.00214 → $0.00281 |
| Opus 5.5 | 19/20 | 18/20 | 20/20 | 20/20 | $0.00495 → $0.00695 |

Los resultados son de los 20 informes principales. El costo es el de la primera ejecución de cada prompt; en la segunda varió menos de un 10%.

- **Validación:** con `v2`, 6/6 en los tres modelos y en ambas ejecuciones. Con `v1`, Haiku falló `h02` en las dos ejecuciones.
- **7 casos corregidos y 0 empeorados.** Haiku corrigió `r017`, `r019`, `r020` y `h02`; Sonnet y Opus, `r017`; Opus, también `r020`.
- **Citas:** todas fueron literales; el código lo comprobó sin costo.
- **Juez:** no dejó ninguna respuesta pendiente y aprobó todos los riesgos escritos de `v2`. Solo se revisó a mano con `v1`, en la lección 2.

**Elección para este conjunto de casos: Haiku 5.5 con `v2`.** Supera el 90% en las dos ejecuciones y cuesta unas **12 veces menos** que Sonnet por tarea completada. No hizo falta subir el `effort` ni cambiar de modelo, igual que en el curso: el modelo más barato pasa de 84–85% a 100%.

## Paso 5: revisar todas las columnas

- **Ninguna respuesta correcta empeoró.** `compare` lo comprueba caso por caso y en las dos ejecuciones.
- **`v1` cambia entre ejecuciones.** Haiku acertó `r019` solo en la segunda, y Opus falló `r020` en la segunda pero no en la primera. Con una sola ejecución, `v1` habría parecido mejor o peor según el caso.
- **La variación apareció en los informes sin riesgo:** el modelo escribía "no hay riesgo activo" en vez de devolver `null`. El ID y el estado fueron correctos en todas las respuestas, así que no se reprodujo la variación en `schedule_status` que describe el curso.
- **`v2` cuesta más por informe.** Haiku pasó de ~90 a ~300 tokens de salida, sobre todo porque razonó más (de ~15 a ~200 tokens). Por tarea completada, cuesta **un 70% más**. El curso también muestra este efecto: el costo de ejecución de Haiku 4.5 sube de $0.0380 a $0.0468, aunque el costo por completada se mantiene porque completa más tareas.

## Validación del curso contra la API actual

| Afirmación | Resultado |
|---|---|
| Corregir el prompt sube al modelo más barato del 84% al 100% | ✅ Reproducido con Haiku 5.5: 17–18/20 → 20/20 en dos ejecuciones. |
| Decir cuándo usar `null` y citar primero elimina las respuestas no respaldadas | ✅ De 1–4 por modelo y ejecución con `v1` a 0 con `v2`. ⚠️ No se probó cuál de los dos cambios lo consiguió. |
| Citar primero con `<source>` y extraer el JSON que sigue | ⚠️ Es incompatible con la salida estructurada; se usó un campo. El parser del curso se tradujo y probó sin llamar a la API. |
| La corrección no rompió respuestas correctas | ✅ Ninguna empeoró, ni en los casos principales ni en los de validación. |
| Un mismo caso cambia entre ejecuciones; hay que repetir 2+ veces | ✅ Se vio en `v1` (`r019`, `r020`), aunque no en `schedule_status`. |
| Haiku 5.5 tiene `effort: medium` por defecto | ✅ Según la referencia de la API. No se probaron niveles más altos porque no hacía falta. |
| La corrección no cambia el costo por completada | ⚠️ Depende del caso. Con Haiku 5.5, el razonamiento más largo lo subió un 70%. |

## Costo real

| Fase | Qué ejecutó | Estimado | Real |
|---|---|---|---|
| 1 | `v1` #1 (validación) y `v2` #1 | $0.77–$1.13 | **$0.652** |
| 2 | Segunda ejecución de `v1` y `v2` | $0.85–$1.26 (recalculado con la fase 1) | **$0.760** |
| **Total** | 252 extracciones y 91 llamadas al juez | | **$1.412** |

- **El juez reutilizó 89 de 180 veredictos**, porque muchas respuestas se repitieron. Sin eso, el costo del juez casi se habría duplicado.
- **La estimación mejoró con datos medidos.** La primera suponía 300 tokens de salida por extracción. Con las salidas de la fase 1, la de la fase 2 fue más precisa.
- **El tope fue conjunto.** Ahora `--budget` permite repartir un solo presupuesto entre varios comandos. Así se evitó que los topes por comando sumaran más que el límite aprobado.

## Trampas

- **Corregir el prompt no siempre es gratis.** Hay que medir su costo por tarea completada, igual que el de un modelo.
- **Una sola ejecución puede engañar,** sobre todo cuando la diferencia es de uno o dos casos.
- **Los informes usados para diagnosticar ya no sirven para validar.** Hacen falta casos nuevos que nadie haya usado para encontrar el fallo.
- **Al corregir un fallo hay que buscar el contrario.** Si se insiste en devolver `null` cuando no hay riesgo, el modelo puede empezar a devolver `null` cuando sí lo hay. Los informes `h04`–`h06` lo comprueban.
- **Dos cambios a la vez impiden saber cuál funcionó.** Probar "solo `null`" y "solo cita" costaría unos $0.30–$0.40 por variante y ejecución.
- **Hay pocos casos y todos son ficticios:** 26 informes, todos escritos por Claude, incluidos los 6 de validación. Sirven para practicar, no para decidir en producción.
- **El saldo de la API puede acabarse a mitad de una ejecución.** Por eso cada resultado se guarda al recibirlo, y repetir el comando completa solo lo que falta.

## Comandos

| Comando | Qué hace | Costo |
|---|---|---|
| `npm run evals:mvp -- estimate --reps=v1:2,v2:2` | Estima varias ejecuciones; descuenta lo guardado y los veredictos reutilizables | gratis |
| `npm run evals:mvp -- extract --prompt=v2 --rep=1 --run` | Extrae con `v2` en los 26 informes y los 3 modelos | ~$0.25 |
| `npm run evals:mvp -- extract --prompt=v1 --rep=2 --run` | Segunda ejecución de `v1` | ~$0.18 |
| `npm run evals:mvp -- judge --prompt=v2 --rep=1 --run` | Juzga el texto libre de una ejecución y reutiliza los veredictos idénticos | ~$0.11–$0.45 |
| `npm run evals:mvp -- report --prompt=v2` | Resultados de todas las ejecuciones completas | gratis |
| `npm run evals:mvp -- compare` | Casos arreglados, empeorados e inestables, de `v1` a `v2` | gratis |
| `--budget=0.30` (opción) | Baja el tope de un comando de pago | — |

Los costos son para una ejecución nueva; lo ya guardado no se vuelve a pagar. Los resultados están en `out/intro-evals/mvp/v1/` y `v2/`, que git ignora. Los registros de las fases están en `out/intro-evals/mvp/fase*-leccion3.log`.

## Para recordar
- [ ] Antes de cambiar de modelo, leer los fallos agrupados por tipo de informe y campo.
- [ ] Indicar qué devolver cuando el documento no tiene la respuesta.
- [ ] Pedir que cite la oración en la que se basa la respuesta, y comprobar con código que la cita existe.
- [ ] Repetir los mismos casos, con los mismos modelos, dos o más veces.
- [ ] Contar los casos corregidos **y** los que empeoraron, en todas las columnas.
- [ ] Validar con casos nuevos que no se usaron para diagnosticar.
- [ ] Medir el costo por tarea completada después de cada cambio de prompt.
- [ ] Orden de escalada: prompt → `effort` más alto → modelo más grande.
