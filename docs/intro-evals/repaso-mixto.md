# Repaso mixto: fórmulas y conceptos por reforzar

[← Índice](README.md) · [Repaso por lección](repaso.md)

Explicación detallada de los puntos que quedaron "para seguir revisando" en el [repaso](repaso.md), con un caso inventado nuevo para no repetir ejemplos. Cada fórmula indica **qué significa cada símbolo**, **de dónde sale** y **un ejemplo con números**.

> **Caso de ejemplo — Contabilia** (ficticia): una gestoría que recibe **10,000 facturas al mes**. Un prompt extrae de cada una `proveedor_id`, `fecha`, `total`, `categoria` y `descuento` (`null` si la factura no tiene descuento). Dos contables pueden revisar a mano **150 facturas al mes** como máximo.

## Tabla de fórmulas

| # | Para qué | Fórmula | Símbolos |
|---|---|---|---|
| F1 | Umbral de precisión | **u = 1 − C ÷ V** | C = errores que puedes corregir; V = tareas, ambos en el mismo período |
| F2 | Casos necesarios para demostrarlo | **n ≥ 3 ÷ e** | e = error máximo tolerado = 1 − u |
| F3 | Al menos un fallo en n intentos | **1 − (1 − p)ⁿ** | p = probabilidad de fallo en cada intento |
| F4 | Errores esperados y su variación | **n·p** y **σ = √(n·p·(1 − p))** | n = intentos; σ = desviación típica |
| F5 | Costo por tarea completada | **P ÷ a** | P = precio por llamada; a = precisión (0 a 1) |
| F6 | Costo total por tarea | **P + (1 − a) × E** | E = lo que cuesta un error |
| F7 | Costo de error de equilibrio | **E\* = (P₂ − P₁) ÷ (e₁ − e₂)** | modelo 1 = barato; modelo 2 = caro; e = 1 − a |
| F8 | Precisión total por segmentos | **a = Σ wᵢ × aᵢ** | wᵢ = proporción del segmento i; aᵢ = su precisión |
| F9 | Medidas del juez | **aprobación = AB ÷ B**; **detección = RM ÷ M** | B, M = respuestas buenas y malas; AB = buenas aprobadas; RM = malas rechazadas |
| F10 | Coincidencia del juez | **(AB + RM) ÷ (B + M)** | promedio ponderado de F9 |
| F11 | Batch incompleto | **peor = A ÷ T**; **mejor = (A + F) ÷ T** | A = aciertos; F = faltantes; T = total enviado |
| F12 | Repetir los casos que fallan | **1 − (1 − p²)ⁿ** | p², porque un caso bloquea solo si falla dos veces |
| F13 | Límite de la alerta de drift | **media − 2 × máx(σ, ruido)** | ruido = √(p̃(1 − p̃) ÷ n) |

---

## Bloque A — Los números

### F1. El umbral de precisión

> **u = 1 − C ÷ V**

- **u**: la precisión mínima aceptable, entre 0 y 1 (0.985 = 98.5%).
- **C**: cuántos errores puede **corregir** tu equipo en un período. Contabilia: 150 al mes.
- **V**: cuántas tareas procesas en **el mismo período**. Contabilia: 10,000 al mes.
- **C ÷ V**: la **proporción de errores** que puedes absorber.

**De dónde sale:** si de V tareas solo puedes arreglar C, como mucho puede fallar la fracción C/V. Todo lo demás tiene que salir bien.

**Ejemplo:** 1 − 150 ÷ 10,000 = 1 − 0.015 = **0.985 = 98.5%**. Si el volumen se duplica con los mismos dos contables: 1 − 150 ÷ 20,000 = **99.25%**.

⚠️ C y V tienen que ser del **mismo período**: no mezcles errores al mes con facturas al día.

### F2. Cuántos casos necesitas (regla de 3)

> **n ≥ 3 ÷ e** — con **e = 1 − u**

- **n**: casos de prueba **sin ningún fallo** que necesitas.
- **e**: el error máximo que toleras.
- **3**: viene de la confianza del 95%.

**De dónde sale:** si un modelo tiene un error real e y lo pruebas n veces, la probabilidad de no ver **ningún** fallo es (1 − e)ⁿ. La regla busca el e más grande que todavía haría "creíble" (5% de probabilidad) ver 0 fallos. Resolviendo (1 − e)ⁿ = 0.05 sale e ≈ 3/n. Es una aproximación que funciona bien cuando e es pequeño.

**Al revés:** con n casos sin fallos, el error real **podría llegar hasta ~3/n**.

| Umbral | e | Casos necesarios |
|---|---|---|
| 90% | 0.10 | 3 ÷ 0.10 = **30** |
| 98.5% | 0.015 | 3 ÷ 0.015 = **200** |
| 99.25% | 0.0075 | 3 ÷ 0.0075 = **400** |

**Ejemplo inverso:** 20 casos sin fallos → el error podría llegar a 3/20 = **15%**. Con 20 casos no puedes demostrar ni un 90%.

⚠️ Supone casos **independientes y representativos**. 300 casos casi iguales valen como muchos menos.

### F3. Las probabilidades pequeñas se acumulan

> **P(al menos un fallo) = 1 − (1 − p)ⁿ**

- **p**: probabilidad de que **un** intento salga mal (0.02 = 2%).
- **n**: número de intentos (casos, informes, PRs…).
- **(1 − p)**: probabilidad de que **un** intento salga bien.
- **(1 − p)ⁿ**: probabilidad de que salgan bien **todos**, multiplicando *n* veces.
- **1 − …**: lo contrario de "todos bien", es decir, "al menos uno mal".

**Ejemplo:** p = 0.02, n = 10 → 0.98¹⁰ = 0.817 → 1 − 0.817 = **0.183 ≈ 18%**.

| p | n = 10 | n = 20 | n = 50 | n = 100 |
|---|---|---|---|---|
| 1% | 10% | 18% | 39% | 63% |
| 2% | **18%** | 33% | 64% | 87% |
| 5% | 40% | 64% | 92% | 99% |

**Atajo:** si n·p es pequeño, el resultado se parece a **n × p**: 10 × 0.02 = 0.20, cerca del 18%. Cuando n·p se acerca a 1, el atajo falla.

⚠️ Supone intentos **independientes**: que un fallo no haga más probable el siguiente.

### F4. Cuántos errores esperar y cuánto varían

> **errores esperados = n × p** — **σ = √(n × p × (1 − p))**

- **n × p**: el promedio de errores. Contabilia con 98.5%: 10,000 × 0.015 = **150**.
- **σ (sigma)**: la **desviación típica**, cuánto se aleja normalmente un mes del promedio. √(10,000 × 0.015 × 0.985) = √147.75 ≈ **12**.

**Qué significa:** con un modelo justo en el umbral, la mayoría de los meses tendrás entre **~138 y ~162** errores (150 ± 12). La mitad de los meses estarás **por encima** de 150.

| Precisión | Errores esperados | Meses que superan las 150 revisiones |
|---|---|---|
| 98.5% | 150 | **48%** |
| 99.0% | 100 | ~0% (150 está a más de 5σ) |

**Lección:** el umbral marca el **promedio**, no el peor mes. Conviene dejar margen.

### F5. Costo por tarea completada

> **costo por completada = P ÷ a**

- **P**: precio de **una llamada** (USD).
- **a**: precisión, la fracción de llamadas que salen bien.

**De dónde sale:** para conseguir 1 respuesta buena necesitas en promedio 1/a llamadas. Con a = 0.5 haces 2 llamadas por cada respuesta útil. Cada llamada cuesta P, así que la respuesta útil cuesta P × (1/a) = P/a.

**Ejemplo:** P = $0.0005, a = 0.97 → 0.0005 ÷ 0.97 = **$0.00052**.

⚠️ **No incluye** lo que cuesta **corregir** un error; solo cuenta las llamadas desperdiciadas.

### F6. Costo total por tarea

> **costo total = P + (1 − a) × E**

- **P**: precio por llamada.
- **(1 − a)**: probabilidad de error en cada tarea.
- **E**: cuánto cuesta un error (tiempo de una persona, daño al cliente…).
- **(1 − a) × E**: el costo de los errores **repartido** entre todas las tareas.

**Ejemplo, Contabilia** (E = $1.50, porque son 3 minutos de un contable):

| Modelo | a | P | P + (1 − a) × E | × 10,000 al mes |
|---|---|---|---|---|
| Barato | 0.97 | $0.0005 | 0.0005 + 0.03 × 1.50 = **$0.0455** | **$455** |
| Medio | 0.995 | $0.0040 | 0.0040 + 0.005 × 1.50 = **$0.0115** | **$115** |

**Cuándo usar F5 y cuándo F6:**
- Si los errores entran en una **capacidad ya pagada**, su costo marginal es ~0: aplica el umbral (F1) y compara con **F5**.
- Si **cada error cuesta dinero aparte**, compara con **F6**.

### F7. Costo de error de equilibrio

> **E\* = (P₂ − P₁) ÷ (e₁ − e₂)**

- **P₁, e₁**: precio y tasa de error del modelo **barato** (e₁ = 1 − a₁).
- **P₂, e₂**: precio y tasa de error del modelo **caro**.
- **P₂ − P₁**: cuánto **más** pagas por llamada con el caro.
- **e₁ − e₂**: cuántos errores **menos** comete el caro por tarea.
- **E\***: el costo por error a partir del cual conviene el caro.

**De dónde sale:** se igualan los costos totales de F6, P₁ + e₁·E = P₂ + e₂·E, y se despeja E.

**Ejemplo:** (0.0040 − 0.0005) ÷ (0.03 − 0.005) = 0.0035 ÷ 0.025 = **$0.14**. Si un error cuesta más de 14 centavos, gana el modelo medio. Con E = $1.50, gana con mucha diferencia.

**Interpretación:** es lo que pagas de más por cada error que evitas. Si un error te cuesta más que eso, compensa.

### F8. Precisión total por segmentos

> **a = Σ wᵢ × aᵢ**

- **Σ (sigma mayúscula)**: "suma de todos los segmentos".
- **wᵢ**: proporción del tráfico del segmento i. Todas juntas suman 1.
- **aᵢ**: precisión del modelo **en ese segmento**.

**Ejemplo, Contabilia este mes:**

| Segmento | wᵢ | aᵢ | wᵢ × aᵢ |
|---|---|---|---|
| Nacionales | 0.80 | 0.99 | 0.792 |
| Extranjeras | 0.15 | 0.90 | 0.135 |
| Escaneadas | 0.05 | **0.60** | 0.030 |
| **Total** | 1.00 | | **0.957 = 95.7%** |

Si las escaneadas suben a 0.20 (y las nacionales bajan a 0.65): 0.65 × 0.99 + 0.15 × 0.90 + 0.20 × 0.60 = **0.899 = 89.9%**. **El mismo modelo cae casi 6 puntos sin cambiar nada en él**: eso es drift.

**Dos consecuencias:**
1. Un buen promedio puede esconder un segmento muy malo: aquí, 60% en las escaneadas.
2. Las proporciones (w) de tu suite deben salir de **producción**. Si no, el promedio de la eval no predice el real.

---

## Bloque B — Validar al juez

### F9 y F10. Las dos medidas del juez y la coincidencia

Cada veredicto cae en una de cuatro casillas:

| | La respuesta **es** correcta (B en total) | La respuesta **es** incorrecta (M en total) |
|---|---|---|
| Juez dice **correct** | AB: buenas aprobadas ✅ | **errores que se escapan** ❌ |
| Juez dice **incorrect** | **buenas rechazadas** ❌ | RM: malas rechazadas ✅ |

> **aprobación de buenas = AB ÷ B** — **detección de errores = RM ÷ M** — **coincidencia = (AB + RM) ÷ (B + M)**

- **B**: cuántas respuestas son de verdad correctas; **M**: cuántas son de verdad incorrectas.
- **AB**: de las B buenas, cuántas aprobó el juez.
- **RM**: de las M malas, cuántas rechazó el juez.

**La coincidencia es el promedio ponderado de las dos medidas** (igual que F8):

> coincidencia = (B ÷ (B+M)) × aprobación + (M ÷ (B+M)) × detección

Si casi todo es bueno, B ÷ (B+M) es casi 1 y la coincidencia **refleja casi solo la aprobación**.

**Ejemplo: 1,000 respuestas, B = 950 y M = 50.**

| Juez | AB | RM | Coincidencia | Detección |
|---|---|---|---|---|
| A: aprueba todo | 950 | 0 | (950 + 0) ÷ 1,000 = **95%** | 0 ÷ 50 = **0%** |
| B | 940 | 40 | (940 + 40) ÷ 1,000 = **98%** | 40 ÷ 50 = **80%** |

**Para medir la detección necesitas M > 0: respuestas malas conocidas (controles)**, variadas: inventadas, secundarias, de otro proyecto, negaciones, vacías o con un hecho cambiado.

---

## Bloque C — Calificar con código

### Normalizar, validar y comparar

1. **Normalizar:** llevar la respuesta y lo esperado al mismo formato.
2. **Validar:** comprobar que el valor sea **posible**.
3. **Comparar:** comprobar que sea **el correcto**.

**Ejemplo, campo `total`.** La factura dice "1.234,50 €" y el modelo responde `1234.5`, `"1,234.50"` o `"1.234,50 EUR"`:

| Paso | Qué hace | Qué atrapa | Qué **no** atrapa |
|---|---|---|---|
| Normalizar | Convierte las tres respuestas al número 1234.50 € | Rechazos falsos por formato | — |
| Validar | Exige un total > 0 y razonable | Basura: −5, 999,999,999 | Un total plausible pero equivocado (1,243.50) |
| Comparar | ¿1234.50 = lo esperado? | El total equivocado | — |

**Sin normalizar**, verías fallos falsos e intentarías **arreglar un prompt que no estaba roto**. Lo mejor es exigir el formato en el **esquema de salida** (`total` como número y `fecha` como `YYYY-MM-DD`). Ojo con "03/04/2027": es 3 de abril en España y 4 de marzo en EE. UU.

### La sobrecorrección la detecta el código

**Regla:** si lo esperado es `null` **o** la respuesta es `null`, decide el código:

| Esperado | Respuesta | Resultado |
|---|---|---|
| `null` | `null` | correcto |
| `null` | un valor | incorrecto: valor inventado |
| un valor | `null` | incorrecto: **sobrecorrección** |
| un valor | un valor | normalizar y comparar, o usar el juez si es texto libre |

**Ejemplo:** el prompt pasa a decir *"si no hay un descuento explícito, `null`"* para que deje de inventarlos. Una factura dice "rebaja del 5% por pronto pago" y el modelo responde `null`. El código lo marca como incorrecto **solo si la suite tiene ese caso**. Al arreglar un fallo, añade casos del **fallo contrario**.

---

## Bloque D — CI, Batch y diagnóstico

### Un check obligatorio siempre tiene que informar

| Situación | ¿Informa el check? | Resultado |
|---|---|---|
| El workflow **no arranca** (filtro de carpetas) | No | El PR espera para siempre: **bloqueado** |
| El workflow arranca y el trabajo **se salta** con `if:` | Sí, *skipped* | **Aprobado**, $0 |
| El workflow arranca y ejecuta el eval | Sí | Aprobado o rechazado según el resultado |

Analogía: un guardia que **no vino** no firma, y la puerta no se abre nunca. Un guardia que vino y firmó "nada que revisar" deja pasar.

### F12. Repetir solo los casos que fallan

> **P(bloquear un PR bueno) = 1 − (1 − p²)ⁿ**

- **p**: probabilidad de que un caso falle **por azar** con un prompt bueno.
- **p²**: probabilidad de que falle **dos veces seguidas**: p × p, si las dos ejecuciones son independientes.
- **n**: casos del smoke eval.

**Ejemplo:** n = 15, p = 0.01. Sin repetir: 1 − 0.99¹⁵ = **14%** de PRs buenos bloqueados. Repitiendo los que fallan: 1 − (1 − 0.0001)¹⁵ ≈ **0.15%**.

**Por qué no deja pasar los malos:** un fallo **sistemático**, como `r017` con `v1`, falla siempre, también al repetirlo.

### Qué le puede pasar a una solicitud de Batch

| Resultado | Qué significa | ¿Se cobra? | Qué hacer |
|---|---|---|---|
| *succeeded*, respuesta válida | Todo bien | Sí | Calificar |
| *succeeded*, pero `max_tokens`, `refusal` o JSON inválido | El modelo respondió mal o se cortó | Sí | **Contarlo como fallo del modelo** |
| *errored* | Falló **esa** solicitud: entrada inválida, muy larga o error del servidor | No | Leer el error y reenviar |
| *expired* | El **batch entero** no terminó en 24 h | No | Reenviar |
| *canceled* | Lo cancelaste tú | No | Reenviar si hace falta |

### F11. Precisión de un batch incompleto

> **peor caso = A ÷ T** — **mejor caso = (A + F) ÷ T**

- **T**: solicitudes enviadas. **F**: las que faltan (*errored* o *expired*).
- **A**: aciertos entre las que sí llegaron.
- **Peor caso:** todas las que faltan habrían fallado. **Mejor caso:** todas habrían acertado.

**Ejemplo:** T = 1,500, F = 50, y 95% de 1,450 → A ≈ 1,377. Peor: 1,377 ÷ 1,500 = **91.8%**. Mejor: 1,427 ÷ 1,500 = **95.1%**. Reporta **el rango**: si el umbral cae dentro, no sabes si pasa.

⚠️ Las que faltan **no suelen ser al azar**: las *errored* tienden a ser entradas raras y difíciles. Ignorarlas infla la precisión.

### F13. El límite de la alerta de drift

> **límite = media − 2 × máx(σ, ruido)** — con **ruido = √(p̃ × (1 − p̃) ÷ n)**

- **media**: el promedio de las puntuaciones de las noches recientes (la línea base móvil).
- **σ**: cuánto variaron esas noches entre sí.
- **n**: respuestas calificadas esta noche.
- **ruido**: cuánto puede variar por azar una noche de n respuestas, aunque nada haya cambiado. Es la desviación típica de una proporción.
- **p̃**: la media suavizada, (media × n + 1) ÷ (n + 2), para que el ruido no sea 0 cuando la media es 100%.
- **máx(σ, ruido)**: se usa la mayor de las dos, para no alertar por algo que el azar explica.
- **2 ×**: "dos desviaciones": un cambio más grande del que trae una noche normal.

**Ejemplo:** media 0.94, n = 50 → ruido ≈ √(0.94 × 0.06 ÷ 50) ≈ **0.034**. Con σ = 0.02 → límite = 0.94 − 2 × 0.034 = **0.873**. Una noche con 86% alerta; una con 88%, no. Además, no se alerta con menos de **5 noches** de historial.

### Diagnóstico: cada hipótesis con su prueba

| Si repites o haces… | …mides | Responde a |
|---|---|---|
| La misma solicitud al **modelo** | La variación del modelo | ¿Falla siempre o a veces? |
| La misma respuesta al **juez** | La variación del juez | ¿El veredicto es estable? |
| Una **muestra más grande** del mismo tráfico | La mala suerte de la muestra | ¿Fue una noche rara? |
| La **suite completa** con la configuración actual | Si **tu sistema** cambió | ¿El prompt o el modelo siguen bien con casos conocidos? |
| **Segmentar** los fallos por cliente o formato | Si **las entradas** cambiaron | ¿Se concentran en algo nuevo? |
| Que una **persona** lea los rechazos | Si el **juez se equivoca siempre igual** | ¿El juez entiende el formato nuevo? |

---

## Preguntas mixtas (2026-12-14)

**1. Elegir modelo (F1, F2, F3/F4, F6, F7).** Contabilia evalúa tres modelos con 300 facturas:

| Modelo | Fallos en 300 | Precio por llamada |
|---|---|---|
| X | 6 | $0.0004 |
| Y | 2 | $0.0030 |
| Z | 0 | $0.0090 |

- a) ¿Cuál es la precisión de cada uno? ¿Cuáles pasan el umbral del 98.5%?
- b) Para el que pase más justo, ¿qué pasaría con la capacidad de los contables mes a mes?
- c) Si cada error costara $1.50 aparte (sin capacidad fija), ¿cuál elegirías? Compara Y con Z usando el costo de equilibrio.
- d) ¿Z demuestra con 300 casos que su precisión real supera el 98.5%?

**2. El juez de facturas (F9, F10).** Dos jueces con 200 respuestas: 180 buenas y 20 malas conocidas. El juez P aprueba 179 buenas y rechaza 9 malas; el juez Q aprueba 170 buenas y rechaza 19 malas. Calcula coincidencia y detección de cada uno. ¿Cuál usarías para el drift nocturno? ¿Y si cada error que se escapa costara muy poco?

**3. El arreglo del descuento.** La suite pasa de 94% a 99%, pero dos facturas que salían bien ahora fallan.
- a) ¿Cómo sabes si son una regresión real o variación del modelo?
- b) Una devuelve `descuento: "5 %"` y lo esperado es `0.05`. ¿Qué arreglarías: el prompt, el calificador o el esquema?

**4. El CI de Contabilia (F3, F12).** Smoke eval de 15 casos; un prompt bueno falla cada caso con un 1% de probabilidad.
- a) Con tolerancia cero, ¿qué porcentaje de PRs buenos se bloquea?
- b) ¿Y repitiendo una vez cada caso que falla?
- c) Un filtro hace que el workflow solo se dispare con cambios en `prompts/`, y un PR cambia la versión del SDK en `package.json`. ¿Qué dos problemas distintos causa ese filtro?

**5. La alerta de Contabilia (F8, F11, F13).** Se califica el 1% del tráfico (~100 facturas por noche), con línea base del 95%. Una noche: 88%, y 8 solicitudes del batch quedaron *errored*.
- a) ¿Qué harías con esas 8 antes de interpretar el 88%?
- b) 11 de los 12 fallos son facturas escaneadas de un cliente nuevo, y la suite completa con la configuración actual da 99%. ¿Qué concluyes y qué harías después?
