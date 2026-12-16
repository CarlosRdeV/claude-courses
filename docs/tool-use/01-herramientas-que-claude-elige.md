# Lección 1 — Crear herramientas que Claude elige

[Índice](README.md) · [Siguiente →](02-uso-estricto.md)

## Objetivo

Cuando Claude usa mal una herramienta, el problema suele estar en la **definición**, no en el modelo. Hay tres síntomas típicos: llama a la herramienta equivocada, hace varias llamadas para un solo dato, o pasa `0142` donde el código espera `MEG-2026-0142`.

Claude **nunca ve tu función**. Solo ve la definición que envías en `tools` y los resultados que devuelves. Por eso, si tu función devuelve el estado del proyecto pero la descripción no lo dice, para Claude ese dato no existe.

## Las 4 partes de una definición

| Parte | Qué es | Qué controla |
|---|---|---|
| `name` | Cómo Claude llama a la herramienta | — |
| `description` | Texto libre que Claude lee | **La elección de la herramienta**. Es la parte que más influye |
| `input_schema` | JSON Schema de los parámetros; cada uno con su propia `description`; `required` | **El tipo y el formato de cada valor** |
| `input_examples` | Entradas de ejemplo (opcional) | El formato, mostrado en vez de explicado |

Una buena descripción tiene **al menos 3 o 4 oraciones** y cubre cuatro cosas:

1. Qué hace la herramienta.
2. Cuándo usarla y **cuándo no**. Nombra la herramienta que corresponde en cada caso: "para permisos, usa `get_permit_status`".
3. Qué significa cada parámetro.
4. Qué **no** devuelve.

## Combinar herramientas superpuestas

Si varias herramientas hacen casi lo mismo, ni la mejor descripción ayuda: Claude tiene que adivinar. La solución de Meridian fue juntar 4 herramientas de un solo dato en una, `lookup_project_status`, con un parámetro `fields` (un `enum`) que indica qué datos devolver. Las de permisos y facturación hacen trabajos distintos, así que se quedan separadas. Seis herramientas pasaron a tres.

## Corregir solo la parte responsable

| Síntoma | Parte a cambiar |
|---|---|
| Herramienta equivocada, o más llamadas de las necesarias | La `description`; combinar las herramientas que se superponen |
| Valor con el tipo o formato equivocado | La `description` del parámetro, o `input_examples` |

Cambia **una** parte, vuelve a ejecutar la eval y compara.

## Práctica

En `src/tool-use/l1/` armé tres conjuntos de herramientas y una eval de 30 preguntas en español: IDs completos y parciales, trampas ("horas trabajadas, no lo facturado"), preguntas mixtas, dos proyectos a la vez y 2 que no necesitan herramienta.

**Las herramientas no se ejecutan.** La eval solo califica las llamadas que Claude pide en su primera respuesta. Una pregunta pasa si cumple tres condiciones:

- usa las herramientas correctas;
- pasa el ID completo (`MEG-YYYY-NNNN`);
- no hace llamadas de más.

Para calificar `lite`, el código sabe qué devuelve de verdad cada herramienta. Claude no lo sabe.

| Conjunto | Qué cambia |
|---|---|
| `lite` | 6 herramientas de una línea; el parámetro dice solo `"Project ID."` |
| `full` | 3 herramientas con la descripción de la lección + `input_examples` |
| `full-noex` | `full` sin `input_examples` (un extra: aísla qué aportan los ejemplos) |

### Resultados (Sonnet 5.5, 2026-12-15)

| Conjunto | Puntuación | Llamadas (lo ideal es 32) | Tokens de entrada por pregunta | Costo |
|---|---|---|---|---|
| `lite` | 20/30 (67%) | 44 | 863 | $0.098 |
| `full` | **30/30** | 32 | 1,646 | $0.147 |
| `full-noex` | **30/30** | 32 | 1,226 | $0.116 |

El curso mostraba de 14 a 26 sobre 30 con Sonnet 5. Sonnet 5.5 parte más alto con `lite`, pero la mejora va en la misma dirección.

**Los 10 fallos de `lite` son exactamente los dos síntomas de la lección:**

- **7 por formato:** pasó `"0142"`, `"0417"` o `"2024-0233"`. Con `"Project ID."` como única descripción del parámetro, Claude no tenía cómo saber el formato.
- **3 por herramientas superpuestas:** en "¿va a tiempo?", ninguna descripción decía devolver el estado del proyecto. Claude probó `deadline` + `hours` + incluso `get_permits`. Son las "tres llamadas para un solo dato".

**Los `input_examples` no cambiaron la puntuación** (30/30 con y sin ellos) y cuestan unos 420 tokens por solicitud: **+27% de costo**. En esta eval, la `description` del parámetro ("Full Meridian job number in the format MEG-YYYY-NNNN…") ya bastaba. **Ojo:** dos 30/30 no se pueden distinguir, porque la eval está **saturada**. Para saber si los ejemplos ayudan hacen falta casos más difíciles.

### Experimento: ¿ayudan los `input_examples`? (2×2, 20 preguntas difíciles)

Para salir de la saturación armé 20 preguntas con IDs raros: `142` (sin ceros), `25-0417` (año de 2 dígitos), `meg 2026 88`, `MEG2026/0142`, `MEG-26-0142`, "el 391 del año pasado", "el 0233 de hace dos años"…

En el diseño 2×2, las cuatro variantes usan las 3 herramientas consolidadas y solo cambian dos cosas: si se dice el formato, en la descripción de la herramienta y en la del parámetro, y si hay `input_examples`.

| | Sin ejemplos | Con ejemplos |
|---|---|---|
| **No se dice el formato** ("Project ID.") | `bare`: **0/20** | `ex-only`: **17/20** |
| **Se dice el formato** (`MEG-YYYY-NNNN`) | `full-noex`: **20/20** | `full`: **19/20** |

Tokens de entrada por pregunta: 1,013 · 1,433 · 1,219 · 1,639. Costo total del experimento: $0.34 (80 llamadas, una sola ejecución).

Qué muestra:

- **Sin ninguna pista, Claude copia el texto del usuario tal cual.** Pasó `"meg 2026 88"`, `"MEG2026/0142"` y `"142"`, aunque las descripciones ya decían "job number". No tiene forma de saber que existe un formato.
- **Los ejemplos solos enseñan mucho: de 0 a 17 de 20.** Claude imita la *forma* que ve. Falló donde hacía falta una *regla* que los ejemplos no muestran: rellenar con ceros (`88` → `0088`) y ampliar el año de 2 dígitos (`26` → `2026`).
- **Una regla explícita le gana a los ejemplos.** Con el formato escrito en la descripción, sacó 20/20 sin ejemplos.
- **Con la regla escrita, agregar ejemplos no aportó nada medible** (19/20) y costó ~400 tokens más por solicitud. El único "fallo" de `full` (t18, "el proyecto 88") fue que Claude **preguntó de qué año era** en vez de suponer 2026. Es defendible: mi etiqueta suponía el año en curso. En realidad, la pregunta era ambigua.
- **`fields`:** los ejemplos tampoco hicieron más precisa la elección de campos (16 con `ex-only`, 17 con `full` y 18 con `full-noex`, de 20).

**Conclusión:** los ejemplos sí ayudan, pero como **sustituto** de una buena descripción, no como complemento. Si el formato se puede escribir como regla, escríbelo en la `description` del parámetro. Reserva los ejemplos para lo que cuesta explicar con palabras, como entradas anidadas o combinaciones de parámetros opcionales, y mide si pagan sus tokens.

**Advertencia:** es una sola ejecución con 20 casos. El salto de 0 a 17 es claro. La diferencia de 17 contra 20 son 3 casos, coherentes con la explicación de la regla, pero no está confirmada con repeticiones.

### Validación contra la API actual

- ✅ `input_examples` es un campo normal de la herramienta: no lleva beta y el SDK 1.14 ya lo tipa.
- ⚠️ La lección dice que un ejemplo inválido da 400. Es cierto con `enum` y con `required`, pero **un `pattern` roto se acepta sin error**. Valida tú los ejemplos.
- 💡 **`countTokens` también valida los ejemplos** y da el mismo 400. Sirve para revisar definiciones gratis.
- ✅ Cada ejemplo cuesta unos 105 tokens, como dice la documentación (~100 por ejemplo plano).
- ⚠️ El curso usa `claude-sonnet-5`, que sigue disponible. Aquí usé **`claude-sonnet-5-5`**: mismo precio ($2/$10 por millón de tokens) y nada de esta lección se rompe.
- 💡 Cuando hay `tools`, la API agrega un prompt de sistema oculto: **286 tokens en Sonnet 5.5** y 354 en Sonnet 5, según la página de precios. Por eso Sonnet 5 mide 66 tokens más por pregunta.
- Respaldo ante rechazos (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`) activado, como recomienda la skill. El informe marca con ⚠️ los casos en que respondió el modelo de respaldo. En esta ejecución no hubo ninguno.

### Sonnet 5 → 5.5: qué cambia para las lecciones siguientes

En esta lección no se rompe nada, pero en usos más avanzados sí:

| | Cambio | Qué hacer |
|---|---|---|
| 🔴 | `tool_choice` `any` / `tool` (forzar una herramienta) → 400, también en `countTokens` | `auto` + `strict: true` + instrucción en el prompt, y comprobar que la llamada ocurrió; o salidas estructuradas si solo se quería JSON |
| 🔴 | `thinking: {type: "disabled"}` → 400 | Primero `effort: "low"`; si debe ir sin pensamiento, `{type: "between_tools"}` (effort ≤ `high`, sin otros campos) |
| 🔴 | El pensamiento queda ligado a la conversación (*preserved thinking*): si `system`, `tools` o mensajes anteriores cambian → posible 400, o el modelo lee un pensamiento desactualizado | Historial append-only: no quitar ni agregar herramientas a mitad de la conversación, no borrar recordatorios, no recortar resultados a mano |
| 🔴 | Computer use: solo `computer_toolset_20260801` | — |
| 🔴 | Advisor: no acepta a Sonnet 5 ni a Opus 4.x como asesor | — |
| 🟡 | El texto entre llamadas a herramientas llega como bloques `thinking` (vacíos por defecto) | Si una interfaz se queda callada: `display: "updates"` (beta) |
| 🟡 | `effort` recalibrado | `medium` para bucles con varias herramientas, `low` para chat o clasificación |
| 🟡 | Sigue literalmente "minimiza las llamadas a herramientas"; en chat a veces responde de memoria | No desalientes las herramientas en las descripciones |
| 🟡 | A veces se equivoca un poco en el nombre (`bash` por `Bash`) | Devolver `is_error: true` con el nombre exacto en vez de fallar |
| 🟢 | Nuevo: mensajes `system` a mitad de la conversación, cambios de herramientas (beta), `effort` por mensaje (beta), task budgets (beta) | Se verán en las lecciones que los usen |

### Comandos

| Comando | Qué hace | Costo |
|---|---|---|
| `npm run tools:pick -- check` | Lista los conjuntos y las preguntas | gratis |
| `npm run tools:pick -- estimate --sets=lite,full,full-noex` | Cuenta los tokens de entrada (`countTokens`) | gratis |
| `npm run tools:pick -- examples --run` | ¿Un `input_example` inválido da 400? (enum, required, pattern) | ~$0.01 |
| `npm run tools:pick -- run --run --sets=lite,full` | La eval de la lección (tope de $1) | ~$0.25 |
| `npm run tools:pick -- run --run --sets=full-noex` | El conjunto sin ejemplos | ~$0.12 |
| `npm run tools:pick -- report --sets=lite,full,full-noex` | Vuelve a calificar lo guardado | gratis |
| `npm run tools:pick -- run --run --cases=tricky --sets=bare,ex-only,full-noex,full` | Experimento 2×2 con 20 preguntas difíciles | ~$0.34 |

Opciones: `--model=claude-sonnet-5` (el del curso), `--limit=N` (solo las primeras N preguntas), `--cases=tricky` (las 20 difíciles). Los resultados quedan en `out/tool-use/l1-<modelo>-<set>.json`.

## Para recordar

- [ ] Claude solo ve la definición y los resultados, nunca tu función. Si Claude usa mal una herramienta, revisa primero la definición.
- [ ] La descripción decide **qué** herramienta se usa: 3–4 oraciones o más, incluyendo cuándo **no** usarla y qué **no** devuelve, nombrando la alternativa.
- [ ] El esquema decide **cómo** se llena: el formato va en la `description` del parámetro; un `enum` limita los valores.
- [ ] Herramientas superpuestas → una sola con un parámetro (`fields`). Menos herramientas, menos adivinanzas.
- [ ] Sin ninguna pista de formato, Claude copia el texto del usuario tal cual (0/20).
- [ ] Los `input_examples` enseñan la *forma* (de 0 a 17/20), pero no las *reglas* (rellenar con ceros, ampliar el año). Una regla escrita en la descripción ganó (20/20) y, con ella, los ejemplos no sumaron nada.
- [ ] `input_examples` cuesta ~100 tokens por ejemplo en **cada** solicitud. Úsalos para lo difícil de explicar con palabras, y mide.
- [ ] La API no valida `pattern` en los ejemplos; `countTokens` sí valida `enum` y `required`, y es gratis.
- [ ] Mide con una eval y cambia una sola parte a la vez. Si llega al 100%, está saturada: agrega casos más difíciles.
- [ ] En Sonnet 5.5 / Opus 5.5 no se puede forzar una herramienta: `auto` + `strict` + prompt + comprobar la llamada.
