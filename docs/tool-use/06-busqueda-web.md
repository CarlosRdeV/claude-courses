# Lección 6 — Búsqueda web: respuestas de los sitios en los que confías

[← Anterior](05-ejecucion-de-codigo.md) · [Índice](README.md) · [Siguiente →](07-computer-use.md)

## Objetivo

Claude responde con lo que aprendió en su entrenamiento. No sabe nada posterior, ni nada que nunca vio. Con la **búsqueda web**, Claude busca por su cuenta mientras trabaja y responde a partir de lo que encuentra.

El caso de Meridian: una propuesta cita 4 estándares canadienses por número y por cláusula. Meridian asume responsabilidad profesional si alguna cita está mal, así que cada referencia tiene que verificarse contra **fuentes oficiales**.

## La herramienta

Es una **herramienta de servidor**, como la ejecución de código de la lección 5: basta una entrada en `tools`, sin controlador ni `tool_result`. Normalmente toda la búsqueda ocurre en **una sola solicitud**. Si la respuesta trae `pause_turn`, se reenvía igual que en la lección 5, con el mismo `container`.

```ts
const tools = [{
  type: "web_search_20260209", // copy the version from the tool reference
  name: "web_search",          // always web_search
  max_uses: 10,
  allowed_domains: ["csagroup.org", "cwbgroup.org", "ontario.ca", "canada.ca"],
}];
```

| Versión | Qué tiene |
|---|---|
| `web_search_20250305` | Básica: los resultados entran completos al contexto |
| `web_search_20260209` (la del curso) | **Filtrado dinámico**: Claude ejecuta código que filtra los resultados, y solo entra al contexto lo relevante. Está activo por defecto en Claude 4.6 y posteriores |
| `web_search_20260318` | Lo mismo, más `response_inclusion` (`"excluded"` quita de la respuesta los bloques intermedios del filtrado) |

## Limitar los sitios: `allowed_domains`

La web abierta está llena de foros y revendedores. `allowed_domains` limita los resultados a los sitios de la lista. Probé los formatos con `countTokens`, que es gratis:

| Valor | Resultado |
|---|---|
| `csagroup.org` | ✅ También incluye subdominios: aparecieron `store.csagroup.org` y `central.bac-lac.canada.ca` |
| `canada.ca/en` | ✅ Acepta rutas |
| `https://csagroup.org` | ❌ 400 "not a valid domain format" |
| `*.csagroup.org` | ❌ 400 "Wildcards… not supported" |
| `allowed_domains` y `blocked_domains` juntos | ❌ 400 "Only one of…" |

## Leer la respuesta

- La respuesta puede llegar en **varios bloques `text`**, con búsquedas intercaladas: hay que unirlos todos.
- Cada búsqueda agrega un `server_tool_use` con la consulta (`input.query`) y un `web_search_tool_result` con la lista de resultados (`title`, `url`, `page_age`, `encrypted_content`). Si la búsqueda falla, llega `web_search_tool_result_error` con un `error_code`, y aun así la respuesta HTTP es 200.
- Las **citas** vienen en `text.citations` como `web_search_result_location` (`url`, `title`, `cited_text`). Esos campos no cuentan como tokens.
- En conversaciones de varios turnos, hay que reenviar los bloques **sin cambios**, con `encrypted_content` y `encrypted_index`; si no, la API devuelve 400.

## La práctica

`src/tool-use/l6/websearch.ts` usa un extracto con 4 referencias, con errores plantados de memoria. Los resultados de abajo dicen qué respaldan las fuentes.

| Ref. | Qué dice el extracto | Lo plantado |
|---|---|---|
| R1 | CWB certifica conforme a CSA W47.1 | Correcta |
| R2 | CSA S16, diseño de estructuras de acero | Correcta |
| R3 | CSA A23.3, **cláusula 23**, diseño sísmico | Cláusula mal: es la 21 |
| R4 | CSA **W59** para losas de concreto | Incorrecta: W59 es soldadura de acero |

Probé 4 modos: `course` (`20260209` + 4 dominios), `new` (`20260318`), `basic` (`20250305`, sin filtrado) y `open` (`20260209` sin lista).

### Ronda 1: Sonnet 5.5 no buscó

Con el prompt "verifica cada referencia contra fuentes oficiales", Claude hizo **0 búsquedas** en los 4 modos. Contestó de memoria y lo admitió: "No hice búsquedas en fuentes oficiales". Los veredictos coincidieron con lo plantado, pero:

- No hubo ninguna fuente, y eso es justo lo que Meridian necesita.
- En `open` se contradijo sobre la cláusula 23: dijo primero "contención de líquidos", luego "sísmica" y luego "tilt-up".

Con `tool_choice: auto`, Claude decide si usar la herramienta, y a `effort: medium` usa menos herramientas. En Sonnet 5.5 no se puede forzar con `tool_choice` (`any` o `tool` dan 400). La solución fue el **prompt**: "Busca cada referencia con web_search antes de juzgarla; no uses tu memoria como fuente… si no aparece, responde 'no verificable'". Después hay que **comprobar** que hubo búsquedas (`usage.server_tool_use.web_search_requests`).

### Ronda 2: con el prompt explícito

| Modo | Búsquedas | Código | Tokens de entrada | Costo | Citas | Dominios | Veredictos |
|---|---|---|---|---|---|---|---|
| `course` (20260209) | 7 | 3 | 31 938 | $0.145 | 0 | ✅ | 3/4 (R3: "no verificable") |
| `new` (20260318) | 5 | 2 | 24 515 | $0.112 | 0 | ✅ | 4/4 |
| `basic` (20250305) | 4 | 0 | 56 504 | $0.164 | 7 | ✅ | 4/4 |
| `open` (sin lista) | 9 | 4 | 45 691 | $0.195 | 0 | ❌ 20 sitios fuera | 4/4 |

Lo que se vio:

- **`allowed_domains` funciona.** Sin lista, los resultados incluyeron scribd, studylib, un sitio de squarespace, wikipedia, páginas académicas de otros países y tiendas de revendedores.
- **El filtrado dinámico ahorra tokens.** Por búsqueda, `basic` gastó unos 13K tokens de entrada y `course` unos 3.6K, alrededor de 4 veces menos. En total, `course` gastó 43 % menos tokens, aun con 3 búsquedas más y unos 3.1K tokens extra de prompt (la primera llamada son 6 374 tokens, contra 3 226 de `basic`).
- **Con el filtrado dinámico no llegaron citas.** Solo `basic` devolvió bloques `web_search_result_location`. Si hace falta una cita por afirmación verificable por máquina, este es un costo del filtrado. Las URL de los `web_search_tool_result` sí llegan.
- **Fue el veredicto más honesto:** en `course`, R3 salió "no verificable". La página de CSA solo confirma que la cláusula sísmica es la 21 en la edición 2014, y el texto vigente (A23.3:24) es de pago. Mi calificador lo marca ❌, pero es lo que Meridian querría.
- El único modo que afirmó que la cláusula 23 es "Tilt-up wall panels" fue `open`, con fuentes no oficiales.
- En `course` y `open`, la misma consulta sobre W47.1 se repitió 3 veces. Cada búsqueda se cobra.

### Costo

- **$10 por cada 1 000 búsquedas** ($0.01 cada una), además de los tokens. Las búsquedas que fallan no se cobran.
- Los **resultados cuentan como tokens de entrada**, en este turno y en los siguientes de la conversación.
- La ejecución de código del filtrado es **gratis**; solo se pagan sus tokens.
- Lección 6 en total: **$0.685** (ronda 1: $0.069; ronda 2: $0.616).

### Validación contra la API actual

| Afirmación de la lección | Hoy (Sonnet 5.5) | |
|---|---|---|
| `web_search_20260209`, `name: web_search`, sin controlador | Funciona; existe una versión más nueva, `20260318` | ⚠️ |
| El filtrado dinámico está activo por defecto desde Claude 4.6 y deja solo lo relevante | Sí, con unos 4 veces menos tokens por búsqueda, pero **sin citas** en el texto | ⚠️ |
| `allowed_domains`: dominios simples, sin `https://`, con subdominios | Sí; `https://` o comodines dan 400 en `countTokens` | ✅ |
| Normalmente todo ocurre en una sola solicitud; puede haber `pause_turn` | Una sola solicitud en los 8 casos; no hubo `pause_turn` | ✅ |
| Hay que unir los bloques `text`; los resultados traen `title` y `url` | Sí | ✅ |
| Cada búsqueda se cobra aparte de los tokens | $0.01 por búsqueda | ✅ |
| No todas las nubes la ofrecen | Google Cloud (gestionado por Google) y Foundry en Azure solo tienen `20250305` | ✅ |
| Resultado: 2 correctas, 1 con la subcláusula mal y 1 incorrecta | Igual, pero **solo si el prompt exige buscar**; sin eso, Sonnet 5.5 contesta de memoria | ⚠️ |

### Comandos

| Comando | Qué hace | Costo |
|---|---|---|
| `npm run tools:websearch -- excerpt` | Muestra el extracto y la pregunta | gratis |
| `npm run tools:websearch -- probe` | Formatos de `allowed_domains` con `countTokens` | gratis |
| `npm run tools:websearch -- estimate` | Tokens de la primera llamada en cada modo | gratis |
| `npm run tools:websearch -- run --run --modes=course,new,basic,open` | Los 4 modos con el prompt que exige buscar; tope de $1.50 | ~$0.62 |
| `… run --run --prompt=loose --modes=…` | Con el primer prompt (Claude contesta de memoria) | ~$0.07 |

Los resultados quedan en `out/tool-use/l6-claude-sonnet-5-5-<prompt>-<modo>.json`.

## Para recordar

- [ ] La búsqueda web es una **herramienta de servidor**: una entrada en `tools`, sin controlador. Normalmente todo ocurre en una sola solicitud.
- [ ] `allowed_domains` usa dominios simples (`csagroup.org`), que **incluyen subdominios**. `https://` o `*.` dan 400, y no se puede combinar con `blocked_domains`.
- [ ] Tener la herramienta disponible no garantiza que Claude la use. Pide explícitamente buscar y citar, y comprueba `usage.server_tool_use.web_search_requests` antes de confiar en la respuesta.
- [ ] El filtrado dinámico (`20260209`+) gasta unos 4 veces menos tokens por búsqueda, pero en estas pruebas **no devolvió citas**. Si las citas son obligatorias, mide cuál te conviene.
- [ ] Une todos los bloques `text`. Las fuentes están en `web_search_tool_result` (`url`, `title`) y las citas en `text.citations`.
- [ ] El costo es $0.01 por búsqueda, más los resultados como tokens de entrada, también en los turnos siguientes. Limita con `max_uses`.
- [ ] Un "no verificable" honesto vale más que un veredicto correcto sin fuente.
