# Lección 3 — Tu primer agente (el bucle de herramientas)

[← Anterior](02-elegir-modelo.md) · [Índice](README.md) · [Siguiente: Herramientas y Tool Runner →](04-herramientas-y-tool-runner.md)

## Objetivo

Construir un agente que responde "¿Qué me pongo hoy en Austin?" usando una herramienta `get_weather` con respuesta fija (hardcodeada).

## Las tres piezas

1. **Definición de la herramienta** (`tools`): `name`, `description` y un `input_schema` (JSON Schema). Es lo único que Claude "ve" de la herramienta.
2. **`runTool`**: tu código que ejecuta la herramienta. Aquí devuelve un texto fijo; en una app real llamaría a una API o base de datos.
3. **El bucle**: llama a Claude, revisa `stop_reason`, ejecuta herramientas si las pidió, agrega resultados y repite.

## Lo que pasó en la ejecución

```
[iteración 1] stop_reason=tool_use   mensajes=1  in=455
  -> Claude pide: get_weather({"city":"Austin"})
  <- resultado: Weather in Austin: 95F, sunny
[iteración 2] stop_reason=end_turn   mensajes=3  in=553
  -> respuesta final con recomendaciones de ropa
```

1. Claude no sabe el clima, ve que existe `get_weather` → **pide** usarla (`tool_use`), extrayendo `"Austin"` de la pregunta.
2. **Tu código** ejecuta `runTool`. Claude nunca ejecuta nada.
3. Se agregan 2 mensajes: la respuesta de Claude (`assistant`) y el resultado (`user` con `tool_result` + `tool_use_id`).
4. Claude ve el dato y responde (`end_turn`). El dato dice "95F, sunny"; los consejos los pone Claude con su conocimiento.

## ¿Por qué es un bucle?

- **Claude decide cuándo termina**, no tu código. No sabes de antemano cuántas vueltas habrá.
- Puede pedir varias herramientas a la vez o una tras otra según lo que necesite. Esa autonomía es lo que lo hace "agente".
- La conversación se llena de contexto en cada vuelta… y **se reenvía completa** (la API no tiene memoria). Por eso los tokens de entrada subieron de 455 a 553.

## `stop_reason` en el bucle

| Valor | Qué hacer |
|---|---|
| `tool_use` | Ejecutar herramientas, agregar resultados, repetir |
| `end_turn` | Terminó → imprimir texto y salir |
| `max_tokens`, `refusal`, otros | Salir: nada cambió, repetir pagaría la misma petición |

## Mejoras respecto al código del curso

| Mejora | Por qué |
|---|---|
| `MAX_ITERATIONS = 10` | El `while (true)` original podría no parar nunca (y cobrar) |
| `try/catch` + `is_error: true` | Si la herramienta falla, Claude recibe el error y decide qué hacer en vez de romper el programa |
| `max_tokens: 16000` | El pensamiento también consume el límite |
| Agregar `response.content` completo | No solo el texto: incluye los bloques `tool_use` (y `thinking`) que la API necesita |

## Para recordar
- [ ] Claude pide; tu código ejecuta.
- [ ] Cada resultado va con su `tool_use_id`.
- [ ] El historial se reenvía entero en cada vuelta → el costo crece con las vueltas.
- [ ] Siempre poner un límite de iteraciones.
