# Repaso del curso — ideas nuevas y puntos por reforzar

[← Índice](README.md)

Lo que salió de repasar cada lección con preguntas para pensar. Complementa las notas de cada lección: aquí van las ideas que **no estaban en ellas** y los puntos que conviene **volver a revisar**.

## Cómo retomar (estado al 2026-12-15)

Repaso en pausa. Hecho: las 4 lecciones y el repaso mixto ([repaso-mixto.md](repaso-mixto.md)). Falta una **reevaluación**: preguntas **nuevas** (no las mismas), de razonamiento y con números, sobre los puntos que siguen con `- [ ]`. Para empezar basta con pedir "retomemos el repaso de intro-evals".

Por dónde empezar, según los patrones que se repiten:

1. **Hacer la cuenta antes de opinar:** regla de 3 al revés, lo medido frente a lo demostrado, y repetir un caso como segunda oportunidad (p²).
2. **Diagnóstico concreto** (pendiente 3 veces): hipótesis → qué miro → qué resultado la confirma.
3. **El juez:** la coincidencia suma los dos tipos de acierto; la detección se mide con malas conocidas; las falsas alarmas también cuestan.
4. **El costo de un error:** P + (1 − a) × E, una fila a la vez.

## Lección 1 — Cuándo usar qué modelo (repaso del 2026-12-08)

### Ideas nuevas

- **Los casos necesarios crecen con el umbral, no con el volumen.** Con la regla 3/n, demostrar un 99% exige ~300 casos sin fallos; un 90%, ~30. Si Meridian pasa de 50 a 500 informes al mes con la misma capacidad de revisión (5), el umbral sube a 99% y 20 casos ya no alcanzan.
- **Costo por tarea completada = precio por llamada ÷ precisión.** Un modelo más caro gana si su precisión es mayor en mayor proporción que su precio. Ejemplo: X ($0.0020, 80%) cuesta $0.0025 por tarea completada; Y ($0.0024) necesita **más de 96%** para ganarle.
- **La regla del umbral y la cuenta de costo total pueden elegir modelos distintos.** Con A (95%, $0.001) y B (99%, $0.010), y un umbral del 90%, la regla elige A. Si cada error tiene un costo propio de $2.50, B es 3.6 veces más barato ($35 frente a $126 por cada 1,000 informes). B gana en cuanto un error cuesta más de ~$0.22.
- **Cuándo es correcta la regla del umbral:** cuando los errores bajo el umbral caben en una capacidad **ya pagada**, como el sueldo de quienes revisan, y su costo marginal es casi cero. Deja de serlo si:
  - esas horas tenían otro uso;
  - el error no se detecta y llega al cliente;
  - cada error extra se paga aparte, con horas extra o contratistas.
- **Hay que dejar margen sobre el umbral por el azar.** Con 50 informes al mes y 5 revisiones posibles, un modelo con exactamente 90% de precisión **supera esa capacidad el 38% de los meses**. Con 95%, el 4%; con 98%, casi nunca. Es una distribución binomial.
- **El promedio depende de la mezcla.** Haiku 4.5 (100% típicos, 50% sin riesgo) da 97.5% con 5% de casos sin riesgo, 90% con 20% y 80% con 40%. La mezcla de la suite debe salir de los datos de producción.

### Para seguir revisando

- [ ] **No subestimar el costo de un error frente al precio de la llamada.** La primera intuición fue elegir el modelo barato porque "el error solo cuesta $2.50", pero eso es 2,500 veces el precio de la llamada. Antes de decidir, hacer la cuenta: llamadas + errores × costo del error.
  - **2026-12-14: mejorando.** Ya hace la cuenta precio + errores × costo, pero mezcló filas de la tabla (precio de X con los errores de Y) y comparó X con Y en lugar de Y con Z. Hacer la cuenta **por modelo, una fila a la vez**: P + (1 − a) × E.
- [ ] **Precisión de un segmento.** Fallar en la mitad de los informes sin riesgo es un 50% de precisión en ese segmento, no un 0%. Al combinar segmentos: precisión total = Σ (proporción del segmento × precisión del segmento).
- [ ] **Costo por llamada frente a costo por tarea completada.** La primera vez no quedó claro; con el ejemplo M/G se entendió. Repasar el ejemplo: M ($0.0010, 50%) parece más barato por llamada, pero G ($0.0015, 100%) es más barato por tarea completada.

## Lección 2 — Crea una evaluación mínima viable (repaso del 2026-12-09)

### Ideas nuevas

- **Validar y calificar son cosas distintas.** Validar comprueba que el formato y el valor sean posibles (una fecha creíble, un presupuesto no negativo). Calificar comprueba que el valor sea **el correcto** para ese informe. Una respuesta plausible pero equivocada pasa la validación.
- **Para calificar con código hay que normalizar antes de comparar:** fechas a `YYYY-MM-DD`, números con coma o punto decimal al mismo valor. Mejor aún, exigir el formato en el esquema de salida para que el calificador solo tenga que comparar.
- **El juez y el código pueden medir cosas distintas:** el significado o el formato acordado. En `r019`, para una alerta automática gana el código (habría sido una falsa alarma). La solución es no pedirle al juez lo que ya decide el código.
- **Un error en una etiqueta se ve distinto según el diseño.** Si el juez ve la respuesta esperada, el error aparece como un fallo raro de todos los modelos. Si no la ve, la puntuación sale bien pero el error queda oculto hasta la revisión manual. Corregir una etiqueta está bien si la corrección sale del informe y no de la respuesta del modelo.
- **Señal de un caso mal hecho:** todos los modelos, incluso el mejor, fallan siempre ese caso, aunque cambies el prompt.

### Para seguir revisando

- [ ] **La coincidencia con el código no prueba que el juez sirva.** Si casi todas las respuestas son correctas, un juez que siempre aprueba coincide en un 95% y no detecta ningún error. Medir aparte qué porcentaje de las respuestas **malas conocidas** rechaza el juez: para eso están los controles. Al principio se confundió con el porcentaje de casos con riesgo en la suite.
- [ ] **Al elegir un calificador de código, pensar en la normalización, no solo en la validación.** Primero salieron solo validaciones de rango (1980, 2103, números negativos o gigantes).
  - **2026-12-15: mejorado.** Ante `"5 %"` frente a `0.05` vio de inmediato que era un problema de formato y no del prompt, y propuso exigir el formato en la salida (el esquema). Falta añadir la otra mitad: normalizar en el calificador, porque un esquema con `number` todavía permite `5` en lugar de `0.05`.

## Lección 3 — Itera el prompt antes de actualizar el modelo (repaso del 2026-12-09)

### Ideas nuevas

- **Fallos concentrados o repartidos.** Si se concentran en un tipo de informe y un campo, suelen compartir una causa, a menudo un hueco del prompt. Si están repartidos y cambian entre ejecuciones, apuntan a falta de capacidad o a variación del modelo, donde un `effort` más alto suele ayudar. Si están repartidos pero se repiten, pueden ser varios huecos pequeños. Siempre hay que leer cada fallo.
- **Por qué funciona citar primero:** el modelo genera un token tras otro, así que copiar antes la oración ancla la respuesta a ese texto. Con salida estructurada, el orden de los campos del esquema es el orden en que se generan. Además, la cita se puede comprobar con código.
- **Antes de usar un modelo mayor como parche, comprueba que no falla los mismos casos.** Con `v1`, Sonnet y Opus también fallaron `r017` en todas las ejecuciones: cambiar de modelo habría costado 10 veces más sin arreglar el fallo.
- **Con 500 informes al mes y 5 revisiones posibles (umbral del 99%):**
  - Sonnet + `v1` (95%) no llega ni con lo medido.
  - Haiku + `v2` (60 respuestas sin fallos) tampoco lo demuestra: con 3/n, el error aún podría llegar al ~5%.
  - Coste mensual: ~$1.07 frente a ~$0.11.
- **Experimento para saber qué cambio funcionó:** dos variantes (`v1` + solo `null`, `v1` + solo cita), con Haiku (el que más falla y el más barato), centradas en los casos sin riesgo y los de validación, con varias ejecuciones. "Basta con el `null`" significa que esa variante iguala a `v2` en todas las ejecuciones.
- **Un caso que habría pasado desapercibido:** ningún caso original tenía un riesgo "poco probable" como `h04`. Los casos de validación deben incluir el fallo contrario al que estás arreglando.

### Para seguir revisando

- [x] **La cuenta del umbral: 1 − capacidad ÷ volumen.** No se recordó al aplicarla a 500 informes (99%). Viene de la lección 1.
  - **2026-12-14: consolidado.** En el repaso mixto calculó bien la precisión de X, Y y Z y los 67 errores al mes de Y frente a la capacidad de 150.
- [ ] **La sobrecorrección se detecta con código, no leyendo explicaciones.** Un `null` donde lo esperado es un riesgo lo marca el código como incorrecto, sin juez: se ve en "holdout completadas" y en los casos rotos de `compare`. El extractor no da explicaciones.
- [ ] **Un juez que aprueba todo no está probado, por muchas respuestas que haya.** Si todas son correctas, aprobarlas no demuestra que sepa rechazar. Hacen falta respuestas malas conocidas. Es la **segunda vez** que aparece este punto (lecciones 2 y 3): repasarlo al empezar la próxima sesión.
  - **2026-12-12: mejorado.** Se propuso solo, sin pistas, añadir respuestas malas a propósito para probar que el juez rechaza. Matices:
    - 200/200 aprobadas no es "sospechoso": demuestra que el juez casi no rechaza respuestas buenas (≤ ~1.5% por 3/n), pero no dice nada de las malas.
    - La medida que falta es respuestas malas rechazadas ÷ respuestas malas, con errores variados: inventado, secundario, otro proyecto, negación, vacío, hecho cambiado.

## Lección 4 — Evals en producción: CI, Batch y drift (repaso del 2026-12-12)

### Ideas nuevas

- **Con la regla por tipo, el smoke eval exige 10/10.** Con 6 típicos (5/6 = 83%) o 2 por tipo (1/2 = 50%), cualquier fallo queda por debajo del 88%. El umbral por tipo solo tiene sentido con suficientes casos por tipo.
- **Dos errores de un check:** bloquear un PR bueno (cuesta repetir el check, ~$0.06 y unos minutos) o dejar pasar uno malo (cuesta errores en producción). Se prefiere reducir el segundo, sin disparar el primero.
- **Aumentar la suite con tolerancia cero empeora los bloqueos injustos.** Con un 2% de fallo por caso, se bloquea el 18% de los PRs buenos con 10 casos y el 33% con 20. Además, el check se vuelve más lento.
- **Solución barata: repetir solo los casos que fallan.** Un fallo aleatorio casi nunca se repite (0.02² → ~0.4% de PRs buenos bloqueados con 10 casos). Uno sistemático (`r017` con `v1`) se repite siempre. Es la idea de la lección 3 (aleatorio frente a sistemático) aplicada al CI.
- **Cada herramienta cubre una cosa:** el check del PR protege antes del *merge*; la suite completa por Batch mide la precisión; el drift vigila las entradas reales.
- **Un check obligatorio siempre tiene que informar algo.** Si el workflow no arranca (por ejemplo, filtrado por carpetas), el check queda esperando para siempre y bloquea el *merge*. La solución es que arranque siempre, mire qué archivos cambiaron y se salte el paso caro con `if:`. Un trabajo saltado cuenta como aprobado y cuesta $0.
- **Lo que puede cambiar el resultado del eval no es solo el prompt:** también los casos, las respuestas esperadas, el código del calificador, el modelo y las dependencias (el SDK). Ante la duda, ejecutarlo.
- **Un batch incompleto da un rango, no un número.** Con 1,450 de 1,500 y 95% de aciertos: peor caso 91.8%, mejor caso 95.1%. Si el umbral queda dentro del rango, no sabes si pasa. Hay que reportar también el denominador real.
- **Las solicitudes que faltan no suelen ser al azar.** Las que dan error tienden a ser entradas raras (muy largas o con formatos extraños), que suelen ser también las difíciles; ignorarlas infla la precisión. Antes de dar el número por bueno: mirar a qué segmentos pertenecen, leer el tipo de error y reenviarlas (no se cobran).
- **Diagnóstico de una alerta de drift (94% → 86%):**
  - **Mala suerte:** se descarta con una muestra más grande de esa misma noche y mirando si la caída se repite.
  - **Cambio del sistema:** revisar los despliegues de ese día y ejecutar la suite completa por Batch con la configuración actual.
  - **Drift real:** los fallos se concentran en un cliente o formato nuevo y la suite sigue al 100%.
  - **Juez equivocado:** una persona lee las respuestas que el juez rechazó, y se pasa el juez por los controles de siempre.
  - La suite completa separa "cambió mi sistema" de "cambiaron las entradas".

### Para seguir revisando

- [x] **Las probabilidades pequeñas se acumulan.** Se pensó que un 2% por caso hacía "muy poco probable" bloquear un PR bueno, pero con 10 casos es el 18% (1 − 0.98¹⁰). Es el mismo patrón que el 38% de meses fuera de capacidad de la lección 1. Ante cualquier "x% por caso", calcular 1 − (1 − x)ⁿ.
  - **2026-12-15: consolidado.** Aplicó sin dudar 1 − 0.99¹⁵ ≈ 14% para 15 casos con un 1% de fallo cada uno.
- [x] **Separar "hacer el trabajo" de "informar al check".** La primera solución propuesta para el PR de documentación ("no ejecutar el test si no se tocan los prompts") era la misma que causaba el bloqueo.
  - **2026-12-15: consolidado.** Con el filtro `prompts/` identificó los dos problemas: el PR queda colgado porque el check obligatorio nunca informa, y un cambio del SDK pasa sin evaluar. Propuso lo correcto: que el workflow arranque siempre y decida dentro si ejecuta las pruebas.
- [ ] **Por qué falla o expira una solicitud de Batch.** Se pensó que expiraban por pensar demasiado, pero el plazo de 24 h es para todo el batch. Una respuesta que piensa demasiado llega cortada (`stop_reason: "max_tokens"`) y cuenta como fallo; no se pierde. Las que dan error suelen ser entradas raras.
  - **2026-12-15: mejorado.** Ante 8 *errored*: leer el error y reenviarlas, sabiendo que no se cobran. Faltó calcular el **rango** mientras tanto (F11) y mirar si las 8 son del segmento sospechoso.
- [ ] **Diagnóstico concreto: para cada causa, qué dato mirar y qué resultado la confirma.** La respuesta a la alerta de drift fue demasiado general ("analizar las entradas").
  - **2026-12-15: sigue pendiente.** Para "¿regresión o variación?" listó acciones (repetir, leer, pedir a una persona) sin decir qué resultado confirma cada hipótesis. La prueba concreta: repetir los 2 casos unas 10 veces con el prompt viejo **y** con el nuevo. Si el viejo acierta 10/10 y el nuevo falla seguido, es regresión; si los dos fallan a veces, es variación.
  - **2026-12-15: sigue pendiente (tercera vez).** Ante el cliente nuevo concluyó bien que es drift de las entradas, pero el siguiente paso fue general ("analizar las entradas, evaluarlas con juez"). Lo concreto: una persona confirma los 11 rechazos; se agregan facturas escaneadas a la suite con respuestas esperadas escritas a mano; se arregla y se mide con esa suite; se vigila el segmento aparte.
- [ ] **Qué mide cada repetición.** Reenviar al juez las respuestas que rechazó mide si el juez es inconsistente. No descarta la mala suerte de la muestra (eso pide una muestra más grande) ni detecta un juez que se equivoca siempre igual (eso pide una persona).

## Repaso mixto (2026-12-14 y 2026-12-15)

**Resultado:** P1 2/4 · P2 detección bien, coincidencia mal · P3 a) a medias, b) bien · P4 2/3 · P5 a) bien, b) a medias.

**Consolidados:** el umbral, que las probabilidades pequeñas se acumulan, y separar el trabajo del check.

**Patrón que se repite:** la intuición se adelanta a la cuenta (P1 d, P4 b), y los diagnósticos se quedan en "analizar" sin decir qué resultado confirma cada cosa (P3 a, P5 b).

### Para seguir revisando

- [ ] **La regla de 3 al revés: 0 fallos en n casos → error ≤ 3/n.** Recordó la fórmula, pero respondió por intuición ("300 son pocos") en vez de aplicarla. Z con 0/300 → error ≤ 1% → precisión ≥ 99%, que **sí** supera el 98.5% (bastaban 200 casos sin fallos). "Pocos casos" depende del umbral: hay que hacer la cuenta.
- [ ] **Con fallos, la precisión medida no es la demostrada.** Y con 2/300 mide un 99.33%, pero su error real podría llegar a ~2.1% (≈ 6.3/300), por encima del 1.5% permitido: pasa el umbral medido sin demostrarlo. Por eso la comparación Y frente a Z (2 contra 0 fallos) es frágil con 300 casos.
- [ ] **La coincidencia cuenta los dos aciertos del juez.** Coincidencia = (buenas aprobadas + malas rechazadas) ÷ total. Se calculó solo con las buenas aprobadas (179/200), y eso hizo creer que P coincidía más que Q. Con la cuenta correcta casi empatan (94% y 94.5%): la coincidencia no distingue a los jueces, la detección sí (45% y 95%).
- [ ] **Un juez que rechaza respuestas buenas tiene un costo: las falsas alarmas.** P rechaza 1 de 180 buenas y Q rechaza 10. Si un error que se escapa cuesta poco y revisar una alarma cuesta tiempo de una persona, P puede ser mejor. La detección (45% y 95%) sí se entendió bien.
- [ ] **Repetir un caso que falla es una segunda oportunidad, no un intento más de fallar.** Se calculó 1 − 0.99³⁰ ≈ 26%, como si cada repetición pudiera bloquear. Un caso bloquea solo si falla **las dos veces**: p² = 0.0001. Entonces 1 − (1 − 0.0001)¹⁵ ≈ **0.15%**. Además solo se repiten los casos que fallan (~0.15 de media), no los 15.

