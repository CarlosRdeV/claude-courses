# Lección 2 — Uso estricto de herramientas: deja de rechazar tus propias llamadas

[← Anterior](01-herramientas-que-claude-elige.md) · [Índice](README.md) · [Siguiente →](03-llamadas-paralelas.md)

## Objetivo

Claude **normalmente** sigue el `input_schema`, pero nada lo obliga. Por eso, a veces tu backend rechaza una llamada que hizo Claude: llega la cadena `"2"` en vez del entero 2, o falta un campo obligatorio. Con `strict: true`, la entrada **siempre** coincide con el esquema.

## Cómo funciona

1. La API **compila** tu JSON Schema en una **gramática**: reglas que dicen qué tokens pueden venir en cada punto.
2. Al escribir la llamada, Claude solo puede elegir tokens que la gramática permite. Esto se llama **muestreo restringido por gramática**: un campo entero recibe un entero.

Para activarlo hacen falta dos cosas:

- `"strict": true` en el **nivel superior** de la herramienta, junto a `name`, `description` e `input_schema`, no dentro del esquema.
- `"additionalProperties": false` en **cada** objeto del esquema.

La primera vez que se usa un esquema nuevo, compilarlo agrega latencia. Después queda en caché 24 horas.

## Genera el esquema desde tu validador

`strict` garantiza que se cumpla **el esquema**, no tus reglas de negocio. Si escribes el esquema a mano, tarde o temprano dirá algo distinto que el validador, y una llamada puede cumplir el esquema y aun así ser rechazada. Por ejemplo, `"PE 46196"` es un `string` válido, pero el validador exige `^PE-\d{5}$`.

La solución es escribir las reglas **una sola vez**, en el validador, y generar el esquema a partir de él.

| Python (Pydantic, el curso) | TypeScript (Zod, esta práctica) | Esquema generado |
|---|---|---|
| `model_config = {"extra": "forbid"}` | `z.object({...}).strict()` | `"additionalProperties": false` |
| `str \| None = Field(pattern=...)` | `z.string().regex(...).nullable()` | `anyOf: [{type: string, pattern}, {type: null}]` |
| `StampRequest.model_json_schema()` | `z.toJSONSchema(StampRequest)` | — |
| `StampRequest.model_validate(call.input)` | `StampRequest.safeParse(call.input)` | — |

## Límites de `strict` (según la lección, noviembre de 2026)

1. Nada de PHI (información de salud protegida) en nombres de propiedades, `enum`, `const` ni `pattern`: el esquema compilado no tiene las mismas protecciones.
2. Los límites (`minimum`, `maximum`, `minLength`, `maxLength`) no se admiten. Revísalos en el validador y descríbelos en la `description`.
3. Los topes se suman entre todas las herramientas de la solicitud: máximo 20 herramientas estrictas, 24 parámetros opcionales y 16 parámetros con `anyOf` o con un arreglo de tipos (los anulables).
4. La entrada **puede no** coincidir con el esquema después de un rechazo, con `max_tokens`, o si un `enum`/`const` regresa con otras mayúsculas.
5. Forzar una herramienta con `tool_choice` `any`/`tool` da 400 en Sonnet 5.5, Opus 5.5 y Fable/Mythos 5.1–5.2: hay que usar `auto`.
6. La llamada programática de herramientas (lección 8) no admite herramientas estrictas.

`strict` controla la **forma**, no los **datos**: no puede inventar un dato que la solicitud nunca dio. Por eso la licencia es anulable.

## Práctica

En `src/tool-use/l2/`:

- `validator.ts`: el validador Zod `StampRequest`, que es la única fuente de las reglas:
  - `drawing_set_id` con formato `DS-NNNNN`;
  - `revision` entero ≥ 1;
  - `discipline` con `enum`;
  - `pe_license_number` con formato `PE-NNNNN` o `null`;
  - `rush`.

  Incluye también el esquema escrito a mano, que se desvió del validador: sin `pattern`, sin `enum`, con la licencia opcional y sin `rush` como `required`.
- `requests.ts`: 100 solicitudes en español, generadas con una semilla fija y con 28 sin licencia, como en la lección. Varían mucho los formatos: `ds64099`, `set #26712`, `R2`, `la tercera revisión`, `PE 46196`, `pe46196`, `licencia 46196`.
- `strict.ts`: envía las solicitudes, valida cada llamada con `StampRequest.safeParse` y cuenta tres cosas: las rechazadas (con el motivo), las aceptadas con datos incorrectos y los `null`.

Modelo: **`claude-haiku-5-5`**. El curso usa `claude-haiku-4-5`; la versión 5.5 cuesta 10 veces menos ($0.10/$0.50 por millón de tokens) y admite `strict`.

### Resultados (2026-12-15)

| Modo | Esquema | `strict` | Rechazadas | Licencia `null` (de 28) | Costo |
|---|---|---|---|---|---|
| `hand` (1.ª ejecución del curso) | escrito a mano | no | **100/100** | 0 | $0.016 |
| `hand-strict` | escrito a mano | **sí** | **100/100** | 0 | $0.015 |
| `generated-loose` | generado | no | **0/100** | 28 | $0.020 |
| `generated` (2.ª ejecución del curso) | generado | **sí** | **0/100** | 28 | $0.021 |

En las 200 llamadas aceptadas no hubo **ningún dato incorrecto**. En el curso, con Haiku 4.5, fueron 79/100 → 0/100.

Por qué falló el esquema a mano:

- **Formatos libres:** Claude copió lo que escribió el usuario (`53216`, `pe55456`, `DS 18980`, `Estructuras`). El esquema no decía el formato, igual que en la lección 1.
- **La cadena `"null"`:** en 27 de las 28 solicitudes sin licencia, Claude mandó el **texto `"null"`**. Como el esquema decía que la licencia era un `string`, no había otra forma de decir "no hay licencia". Si el dato puede faltar, el esquema tiene que permitir `null`.
- **Campos faltantes:** `rush` faltó en 66 llamadas, porque el esquema a mano no lo pedía y el validador sí.

Qué aprendí:

- **`strict` con un esquema equivocado no sirve** (`hand-strict`: 100/100 rechazadas). Lo que arregló todo fue el **esquema generado**.
- **En esta prueba, Haiku 5.5 siguió el esquema generado aun sin `strict`** (0/100), y nunca mandó `"2"` en vez de 2. Aun así, conviene dejar `strict` activado: 0/100 es una buena estadística, pero no una garantía. Además, cuesta lo mismo.

### Validación contra la API actual (`probe`)

| Afirmación de la lección | Resultado | |
|---|---|---|
| `minimum`/`maximum` → 400 | 400 ya en `countTokens`: *"For 'integer' type, property 'minimum' is not supported"* | ✅ |
| `minLength`/`maxLength` → 400 | **Se acepta y no se aplica**: con `maxLength: 5`, Claude mandó 16 caracteres sin error | ❌ peor que un 400 |
| `additionalProperties: false` obligatorio | 400 en `countTokens` | ✅ |
| Máximo 16 anulables | 17 da 400 en `create`, no en `countTokens` | ✅ |
| Máximo 24 opcionales | 25 da 400 en `create`, no en `countTokens` | ✅ |
| `pattern` y `anyOf` con `strict` | Se aceptan y se respetan | ✅ |

Dos trampas del SDK de TypeScript (1.14):

- ⚠️ **`z.int()` genera `minimum`/`maximum`** (los límites del entero seguro) **y `betaZodTool` envía el esquema tal cual**: con `strict: true` da 400. Hay que limpiarlo antes. Aquí lo hace `stripBounds()`, que mueve los límites reales a la `description`.
- ⚠️ El helper de salidas estructuradas (`zodOutputFormat`, `transformJSONSchema`) **pasa `pattern` a la `description`**, así que con él el patrón deja de imponerse. No sirve para herramientas estrictas que dependen de `pattern`.

Además, en una prueba Haiku **no llamó a la herramienta**: con `tool_choice: auto`, eso puede pasar. Comprueba siempre que la llamada ocurrió.

### Comandos

| Comando | Qué hace | Costo |
|---|---|---|
| `npm run tools:strict -- check` | Muestra 5 solicitudes con su resultado esperado | gratis |
| `npm run tools:strict -- estimate --modes=hand,generated,hand-strict,generated-loose` | Cuenta los tokens de entrada | gratis |
| `npm run tools:strict -- probe --run` | Qué esquemas acepta `strict` (`countTokens` y, si pasa, `create`) | < $0.01 |
| `npm run tools:strict -- maxlen --run` | ¿Se aplica `maxLength`? | < $0.001 |
| `npm run tools:strict -- run --run` | Las dos ejecuciones de la lección (`hand`, `generated`), tope de $0.50 | ~$0.04 |
| `npm run tools:strict -- run --run --modes=hand-strict,generated-loose` | Los extras que separan el efecto de `strict` y del esquema | ~$0.04 |
| `npm run tools:strict -- report --modes=hand,generated,hand-strict,generated-loose` | Vuelve a calificar lo guardado | gratis |

Los resultados quedan en `out/tool-use/l2-claude-haiku-5-5-<modo>.json`.

## Para recordar

- [ ] `strict: true` va en el nivel superior de la herramienta y exige `additionalProperties: false` en cada objeto.
- [ ] `strict` garantiza el **esquema**, no tus reglas. Genera el esquema desde el validador (Zod/Pydantic) y valida `call.input` con el mismo validador.
- [ ] Si un dato puede faltar, hazlo **anulable** (`.nullable()`). Si no, llegará `"null"` como texto, o un valor inventado.
- [ ] Los límites (`minimum`, `maxLength`…) van en el validador y en la `description`. `minimum` da 400, y `maxLength` se acepta **sin aplicarse**.
- [ ] En TS: `z.int()` agrega límites que rompen `strict`; limpia el esquema antes de enviarlo.
- [ ] Cuenta los topes de **toda** la solicitud: 20 herramientas estrictas, 24 opcionales, 16 anulables. Los dos últimos solo fallan en `create`.
- [ ] `countTokens` detecta gratis muchos errores de esquema.
- [ ] Revisa siempre `stop_reason` (rechazo, `max_tokens`) y que la llamada haya ocurrido: con `auto` puede no ocurrir.
