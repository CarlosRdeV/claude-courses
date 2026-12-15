# Lección 4 — Evals en producción: CI, Batch y drift

[← Anterior](03-iterar-el-prompt.md) · [Índice](README.md)

## Objetivo

Mantener la eval en uso después del lanzamiento, porque siguen cambiando dos cosas:

- **El prompt:** el equipo lo edita, y una edición puede romper respuestas que estaban bien. → Ejecutar la eval **antes** de fusionar cada cambio.
- **Las entradas reales:** con el tiempo dejan de parecerse a los casos de la suite. → Calificar el **tráfico real** después del lanzamiento.

## Los 4 pasos

1. **Ejecutar unos pocos casos en cada PR** (*smoke eval*). Debe terminar mientras alguien espera.
2. **Impedir el *merge* hasta que pase**, con una verificación obligatoria en la rama. Sin esa regla, una X roja es solo una advertencia.
3. **Ejecutar la suite completa como un solo batch** cada vez que cambien el prompt o el modelo. Nadie espera el resultado, así que cuesta la mitad.
4. **Calificar cada noche una muestra del tráfico real** con un juez, alertar solo si hay una caída real y convertir cada fallo en un caso nuevo.

Regla para elegir la API: **Batch** para lo que nadie espera; **API estándar** para lo que sí se espera, como un *merge*.

## Paso 1: smoke eval en cada PR

| Pieza | Archivo |
|---|---|
| Script | `src/intro-evals/prod/smoke.ts` |
| Workflow | `.github/workflows/smoke-eval.yml` |
| Repositorio | https://github.com/CarlosRdeV/claude-courses (público) |

- **Configuración:** 10 casos (6 típicos, 2 multiproyecto y 2 sin riesgo), Haiku 5.5 y el prompt de producción (`PRODUCTION_PROMPT`, hoy `v2`). En CI tardó **7 s** y costó **~$0.06** por ejecución.
- **Las 4 tareas del workflow:**
  1. ejecutar y guardar los resultados en JSON;
  2. calificarlos contra el umbral;
  3. comentar en el PR, actualizando el comentario anterior en vez de crear otro;
  4. fallar el check si no llega al umbral.
- **Seguridad:** usa `pull_request`, no `pull_request_target`, para que el código de un PR nunca se ejecute con los secretos del repositorio. GitHub no pasa los secretos a los PR que vienen de *forks*.
- **Clave aparte:** el CI usa su propia clave de API, guardada como secret `ANTHROPIC_API_KEY`, para poder revocarla sin afectar la personal.
- **Si la API falla,** el check también falla y el comentario lo explica, para no confundir un error de la API con un prompt roto.

## Paso 2: bloquear el *merge*

Se creó el ruleset `proteger-main`: pide un PR, con 0 aprobaciones, y que el check `smoke-eval` pase.

⚠️ **GitHub solo deja elegir un check que ya se haya ejecutado alguna vez.** Por eso primero se abrió un PR y después se creó el ruleset.

### Lo que pasó con el PR "Simplificar prompt" (`v2` → `v1`)

| Ejecución | Regla | Resultado | ¿Bloqueado? |
|---|---|---|---|
| 1 | Solo el total ≥ 88% (la del curso) | **9/10 (90%)**: falló `r017`, pero Haiku acertó `r020` | ❌ **No**: la regresión pasó |
| 2 | Total **y cada tipo** ≥ 88% | 9/10, pero `missing_risk 1/2` | ✅ **Sí** |

- **Con la regla del curso, la regresión pasó.** Con 10 casos y umbral del 88% se permite un fallo. La regresión solo afecta a los informes sin riesgo, que en el smoke eval son 2. Si Haiku acierta uno por azar, el PR pasa. Es la trampa de la lección 1: **el promedio esconde un 50% en un tipo de caso**.
- **Arreglo:** exigir también el umbral **en cada tipo de informe**. No cuesta más. `v2` acertó todos los casos en todas sus ejecuciones, pero eso no garantiza que nunca falle.
- **El comentario debe explicar el motivo.** Un "❌ 9/10 (90%)" con un umbral del 88% parecía un error. Ahora el título dice qué falló, por ejemplo `missing_risk 1/2 (50%) por debajo del 88%`, y debajo aparece la regla.

### Un PR puede aprobarse a sí mismo

El workflow ejecuta **el código del propio PR**, incluido `smoke.ts`. Un PR que baje el umbral o quite casos pasa su propio check. Por eso:
- el cambio del umbral fue en **su propio PR** (#2), no en el que se estaba evaluando;
- en un equipo, los archivos de la eval deberían necesitar una revisión obligatoria, por ejemplo con `CODEOWNERS` y una aprobación en el ruleset.

## Paso 3: la suite completa por Batch

Comandos: `batch` envía la suite; `collect` recoge los resultados.

- **`custom_id`:** `r001_claude-haiku-5-5`, es decir, caso y modelo. Debe cumplir `^[a-zA-Z0-9_-]{1,64}$` y ser único dentro del batch.
- **Los resultados llegan en cualquier orden:** se emparejan por `custom_id`.
- **Antes de enviarlo se calcula el costo máximo,** porque un batch no se puede detener a mitad. Si supera el tope, no se envía.
- **Al recoger, se revisa primero `request_counts`.** Las solicitudes con error, canceladas o expiradas no se cobran y quedan pendientes. Al reenviar, solo se envían esas.
- **Se guardan dos costos:** `cost` a tarifa estándar, para comparar modelos sin mezclar tarifas, y `billed`, lo que se cobró.
- **`max_tokens: 16000`:** el razonamiento cuenta para ese límite. Un valor bajo puede cortar la respuesta antes de que haya texto.

### Resultado: `v2` #3

| | Solicitudes | Tarifa estándar | Cobrado (Batch) | Duración |
|---|---|---|---|---|
| Extracción | 78 | $0.247 | **$0.123** | < 3 min |
| Juez | 25 enviadas + 32 reutilizadas | $0.191 | **$0.096** | < 2 min |

- **Los tres modelos sacaron 20/20 y 6/6**, como en las ejecuciones #1 y #2. `v2` ya lleva **3 de 3** ejecuciones perfectas.
- **Batch y la reutilización se suman.** Se pagaron $0.219 en vez de $0.438 a tarifa estándar, y los 32 veredictos reutilizados no costaron nada.

## Paso 4: drift nocturno

Script: `src/intro-evals/prod/drift.ts`.

1. **`serve`** simula producción: Haiku 5.5 con el prompt de producción responde los informes de la noche.
2. **`nightly`** toma una muestra (de forma determinista, con un hash), la califica con el juez **sin respuestas esperadas**, compara con la línea base y guarda cada fallo como candidato a caso nuevo.
3. **`labels`** (gratis) compara con respuestas esperadas que el trabajo nocturno nunca ve, para comprobar al juez.

### La regla de alerta, ajustada

La regla del curso: alertar si la noche queda **más de 2σ por debajo de la línea base móvil**, el promedio de las noches recientes.

- **σ = 0:** si todas las noches salen al 100%, un solo fallo dispararía la alerta.
- **Muestras pequeñas:** una noche de 10 respuestas varía mucho por puro azar.
- **Ajuste:** se toma como mínimo el ruido de la muestra, √(p(1−p)/n), con p suavizado como (aciertos + 1)/(n + 2), y no se alerta con **menos de 5 noches** de historial.
- **Con números de ejemplo** (`alert-demo`, gratis): una línea base del 93% admite 88% en 50 respuestas, pero alerta con 80%. Con 10 respuestas, ese mismo 80% no alerta: el límite baja al 71%.

### Resultado de las 2 noches simuladas

| Noche | Informes | Juez | ID y estado (comparados con lo esperado) |
|---|---|---|---|
| 1, formato habitual | 6 | 6/6 | 6/6 |
| 2, cliente nuevo (fechas, listas, multiproyecto) y habitual | 10 | 10/10 | 10/10 |

- **No hubo drift:** Haiku 5.5 acertó los 16 informes, incluidos los multiproyecto con fechas que cruzan febrero. El ejemplo no sirvió para mostrar una alerta. Con 2 noches, la regla tampoco podía disparar.
- **El juez solo ve `top_risk`.** Si el cliente nuevo hubiera roto el estado o el ID, este trabajo nocturno no lo habría detectado. `labels` lo mide por separado. En producción haría falta una rúbrica que cubra todos los campos.
- **Muestreo:** en las noches simuladas se calificó el **100%** porque había muy poco tráfico. Con tráfico real, el curso recomienda **1–5%**.

## Validación del curso

| Afirmación | Resultado |
|---|---|
| El smoke eval en CI termina mientras esperas (~1 min) | ✅ 7 s con Haiku 5.5 y 5 llamadas en paralelo. |
| Umbral del 88% con 10 casos (9 de 10) | ⚠️ El PR malo sacó 9/10 y pasó. Hizo falta exigir el umbral también por tipo de informe. |
| Sin regla de protección, una X roja es solo una advertencia | ✅ Con el ruleset, el *merge* quedó bloqueado. GitHub solo deja elegir checks que ya se ejecutaron. |
| Batch cuesta la mitad | ✅ $0.219 frente a $0.438. |
| Batch tarda "generalmente dentro de la hora" | ✅ Con 78 y 25 solicitudes tardó menos de 3 minutos. |
| Leer `request_counts` antes de calificar | ✅ Implementado. 78/78 y 25/25 *succeeded*. |
| Batch admite las mismas solicitudes que la API normal | ✅ Con salida estructurada, 78/78 respuestas válidas. La documentación no lo menciona; no admite `fallbacks`, `speed` ni `stream`. |
| Alertar con 2σ bajo la línea base móvil | ⚠️ Hace falta un mínimo de ruido y varias noches de historial. |
| El juez califica el tráfico real sin respuestas esperadas | ✅ Funciona, pero solo ve lo que cubre su rúbrica (aquí, `top_risk`). |

## Costo real

| Parte | Clave | Costo |
|---|---|---|
| CI: PR #1 dos veces y PR #2 | CI | ~$0.18 |
| Batch: extracción y juez | Personal | $0.219 |
| Drift: 2 noches | Personal | $0.126 |
| **Total** | | **~$0.53** |

Lo local costó **$0.345** de los $0.80 aprobados. Las pruebas previas se hicieron con un servidor simulado: **$0**.

## Trampas

- **Un smoke eval pequeño y un umbral global dejan pasar regresiones concentradas en un solo tipo de caso.** Conviene exigir el umbral por tipo y, si hace falta, ejecutar cada caso más de una vez.
- **El smoke eval no mide la precisión del modelo.** Sus casos se eligieron para detectar regresiones conocidas; la precisión la mide la suite completa.
- **Un PR puede bajar su propio umbral:** los archivos de la eval necesitan revisión.
- **El check obligatorio solo aparece en el ruleset después de ejecutarse una vez.**
- **Con `main` protegida, todo cambio va por PR, incluidos los commits de Claude.** Cada PR cuesta ~$0.06 de la clave de CI. Después del curso, el workflow omite la eval cuando el PR solo cambia documentación: el job arranca igual y avisa al check, porque un check obligatorio que nunca informa deja el PR colgado (un filtro `paths:` causaría eso).
- **Un batch no se puede detener a mitad:** hay que comprobar el costo máximo antes de enviarlo.
- **Un drift simulado puede no producir drift.** La alerta se probó con números de ejemplo, no con datos reales.
- **El juez solo detecta los fallos que cubre su rúbrica.**

## Comandos

| Comando | Qué hace | Costo |
|---|---|---|
| `npm run evals:smoke -- --run` | Smoke eval local con el prompt de producción (`--prompt=v1` para comparar) | ~$0.06 |
| `npm run evals:mvp -- batch --prompt=v2 --rep=3` | Solo calcula el costo máximo del batch | gratis |
| `npm run evals:mvp -- batch --prompt=v2 --rep=3 --budget=0.30 --run` | Envía el batch de extracción | ~$0.12 |
| `npm run evals:mvp -- batch --kind=judge --prompt=v2 --rep=3 --run` | Envía el batch del juez y reutiliza veredictos idénticos | ~$0.05–$0.15 |
| `npm run evals:mvp -- collect` | Revisa los batches pendientes y guarda los terminados | gratis |
| `npm run evals:drift -- serve --night=night-02 --run` | Simula el tráfico de una noche | < $0.01 |
| `npm run evals:drift -- nightly --night=night-02 --run` | Califica la muestra, compara con la línea base y guarda candidatos | ~$0.05–$0.08 |
| `npm run evals:drift -- labels` | Compara con las respuestas esperadas privadas | gratis |
| `npm run evals:drift -- alert-demo` | Muestra la regla de alerta con números de ejemplo | gratis |

Los resultados están en `out/intro-evals/mvp/` y `out/intro-evals/prod/`, que git ignora. Los candidatos a casos nuevos se guardan en `out/intro-evals/prod/candidates.json`; en estas 2 noches no hubo ninguno.

## Para recordar
- [ ] Smoke eval en cada PR con la API estándar, y la suite completa por Batch.
- [ ] Hacer obligatorio el check en la rama; si no, solo es una advertencia.
- [ ] Exigir el umbral también por tipo de caso: el promedio diluye las regresiones.
- [ ] Explicar en el comentario por qué falló el check.
- [ ] Proteger los archivos de la eval para que un PR no pueda aprobarse a sí mismo.
- [ ] En Batch: `custom_id` único, emparejar por `custom_id`, leer `request_counts` y calcular el costo máximo antes de enviar.
- [ ] No mezclar tarifas estándar y de Batch al comparar modelos.
- [ ] Drift: muestrear 1–5%, calificar con el juez, alertar con línea base y un mínimo de ruido, y convertir cada fallo en un caso nuevo.
- [ ] Revisar a mano algunos veredictos del juez de vez en cuando.
