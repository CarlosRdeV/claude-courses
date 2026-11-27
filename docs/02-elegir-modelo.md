# Lección 2 — Elegir el modelo correcto

[← Anterior](01-primera-llamada.md) · [Índice](README.md) · [Siguiente: Primer agente →](03-primer-agente.md)

## Objetivo

Ejecutar los mismos ejemplos en Haiku, Sonnet y Opus, y comparar calidad, costo y tiempo para escoger el modelo adecuado.

## Los modelos y su precio (USD por millón de tokens)

| Modelo | Entrada | Salida | Perfil |
|---|---|---|---|
| `claude-haiku-5-5` | $0.10 | $0.50 | Rápido y muy barato |
| `claude-sonnet-5-5` | $2 | $10 | Equilibrio calidad/costo |
| `claude-opus-5-5` | $4 | $20 | Máxima calidad de la línea Opus |

## Qué se probó

5 snippets con bug conocido (`expectedBug`) para poder juzgar si el modelo acertó:
1. JS: `add` usa `-` en vez de `+`
2. JS: off-by-one `i <= arr.length`
3. JS: `async` dentro de `forEach` (no espera)
4. Java: comparar strings con `==` en vez de `.equals()`
5. Java: varios inserts sin `@Transactional` (sin rollback)

## Resultados

| Modelo | Costo (5 ejemplos) | Tiempo | Relativo |
|---|---|---|---|
| Haiku 5.5 | $0.00085 | 10.7 s | 1× |
| Sonnet 5.5 | $0.018 | 16.3 s | ~22× |
| Opus 5.5 | $0.041 | 21.5 s | ~48× |

- **Los tres encontraron el bug principal en los 5 casos.**
- Sonnet y Opus agregaron más matices (DTOs, `saveAll`, validar `null`, `UPDATE` atómico).
- **Haiku se equivocó en un caso límite**: dijo que con array vacío no da `NaN` (falso: `0 <= 0` lee `arr[0]` → `undefined` → `NaN`). Opus lo dijo bien.

## Concepto central: "Prueba Haiku primero"

> Si la calidad se mantiene, ya terminaste, y ahorraste mucho dinero.

1. Arma ejemplos representativos con respuesta esperada.
2. Ejecútalos en el modelo más barato.
3. ¿Cumple lo que **tu caso** necesita? → úsalo. ¿No? → sube a Sonnet, luego Opus.

La pregunta no es *"¿qué modelo es mejor?"* sino *"¿cuántos errores extra produce el barato y cuánto cuesta cada error?"*

### Ejemplo de cálculo (100 000 revisiones/mes)
- Sonnet cuesta ~$290/mes más que Haiku.
- Si Haiku falla grave 3% vs. Sonnet 1% → 2 000 errores extra.
- Error barato ($0.10, lo corrige un humano) → $200 → **gana Haiku**.
- Error caro ($5, llega a producción) → $10 000 → **gana Sonnet**.

## Cómo hacer una evaluación seria (eval)

| Práctica | Por qué |
|---|---|
| 20–30+ ejemplos, parecidos al uso real | Con pocos casos fáciles todos aciertan |
| Incluir casos límite y bugs sutiles | Ahí se diferencian los modelos |
| Ejecutar cada ejemplo varias veces (3–5) | Las respuestas no son deterministas → mides una **tasa**, no una anécdota |
| Clasificar errores por gravedad | No detectar el bug ≠ omitir una sugerencia extra |
| Calificar automáticamente (modelo "juez") | Leer cientos de respuestas a mano no escala; revisa una muestra para validar al juez |
| Separar ejemplos de ajuste y de validación | Evita optimizar solo para los casos que ya viste |

### Estrategias más allá de "un modelo para todo"
- **Ruteo**: Haiku para la mayoría, Sonnet/Opus solo para lo crítico (pagos, auth…).
- **Effort**: a veces un modelo grande con `effort` bajo iguala a otro con `effort` alto por menos (ver lección 5).

## Detalle técnico
- Se subió `max_tokens` de 2048 a **16 000**: los modelos piensan por defecto y el pensamiento consume ese límite.
- Se agregó `stopReason` al resultado: si sale `max_tokens`, la respuesta se cortó.
- Las llamadas van en secuencia a propósito (aviso del IDE "await inside a loop") para medir el tiempo real de cada modelo.

## Para recordar
- [ ] Empezar por el modelo más barato y subir solo si hace falta.
- [ ] Medir con ejemplos propios, varias corridas.
- [ ] Decidir según el costo del error en **tu** caso de uso.
