# Lección 6 — Herramientas del servidor

[← Anterior](05-pensamiento.md) · [Índice](README.md) · [Siguiente: Skills →](07-skills.md)

## Objetivo

Usar herramientas que **Anthropic ejecuta en su servidor**: búsqueda web, ejecución de código y descarga de páginas. No las programas ni las ejecutas tú.

## Las herramientas

| Herramienta | `type` | Para qué |
|---|---|---|
| Web search | `web_search_20260209` | Buscar información actual en internet |
| Code execution | `code_execution_20260521` (o `_20260120`) | Claude escribe y ejecuta Python/bash en un sandbox |
| Web fetch | `web_fetch_20260209` | Descargar y leer una página concreta |

```ts
tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 3 }]
```

### Versionado
- La versión va en el `type` (fecha de publicación). **Tú decides** cuándo actualizar; la versión vieja sigue funcionando.
- La SDK solo necesita estar al día para tener los tipos de TypeScript.

## Diferencia clave con tus propias herramientas

| | Propias (`get_weather`) | Del servidor (`web_search`) |
|---|---|---|
| Quién ejecuta | Tu código | Anthropic |
| `stop_reason` | `tool_use` → te toca actuar | `end_turn` → ya viene resuelto |
| Devuelves `tool_result` | Sí | No |
| Bucle | Tuyo (o Tool Runner) | Ocurre en el servidor |

**Matices:**
- **`pause_turn`**: si la ejecución tarda mucho, la API pausa. Reenvía la respuesta tal cual y continúa (una vuelta extra, sin ejecutar nada).
- **Mezcla**: si combinas herramientas del servidor con propias, cuando Claude pida una propia vuelves a necesitar el bucle.

## Nuevos tipos de bloques en la respuesta

| Bloque | Qué es |
|---|---|
| `server_tool_use` | Claude pidió una herramienta del servidor |
| `web_search_tool_result` | Resultados de búsqueda (título, URL) |
| `web_fetch_tool_result` | Contenido de la página descargada |
| `bash_code_execution_tool_result` | Salida del código: `stdout`, `stderr`, `return_code` |
| `code_execution_tool_result` | Salida del código del filtrado dinámico |
| `thinking`, `text` | Pensamiento (vacío por defecto) y respuesta |

## Lo que se observó

1. **Web search** respondió correctamente con información posterior al entrenamiento del modelo (lanzamiento de Fable 5.2 / Mythos 5.2, 9-nov-2026).
2. **Filtrado dinámico**: aunque solo se activó `web_search`, aparecieron llamadas a `code_execution`. Las versiones `_20260209` hacen que Claude escriba código que filtra los resultados antes de leerlos → **no declares `code_execution` junto con ellas** (ya va incluido).
3. **Code execution**: ambas versiones devolvieron `bash_code_execution_tool_result` (media 5.5; desviación poblacional 2.87 / muestral 3.03). `_20260120` añade estado persistente y llamadas programáticas a tus herramientas; `_20260521` es la recomendada para código simple.
4. **Web fetch**: descargó la página, procesó el contenido con Python, falló, se corrigió y volvió a intentar — todo en una sola llamada.
5. **Web fetch solo descarga URLs que ya aparecen en la conversación** (seguridad).

## Errores: no lanzan excepción
- Un fallo de herramienta del servidor llega como **bloque con código de error** (ej. `detection_timeout`), con HTTP 200.
- En `web_search_tool_result`: éxito → `content` es **lista**; error → **objeto** con `error_code`. Verifica con `Array.isArray` antes de recorrer.

## Costos: ojo

| Llamada | Tokens de entrada | Costo aprox. (Opus 5) |
|---|---|---|
| Code execution | ~6 000 | ~$0.04 |
| Web search | ~14 000 | ~$0.08 + cargo por búsqueda |
| **Web fetch** | **~41 500** | **~$0.23** |

- El contenido descargado entra como tokens de entrada → una sola página puede costar más que muchas llamadas normales.
- Limita con `max_uses` y, en producción, `allowed_domains`.
- `usage.server_tool_use` cuenta las búsquedas/descargas cobradas.

## Para recordar
- [ ] Herramientas del servidor = sin `runTool`, sin bucle propio (salvo `pause_turn`).
- [ ] La versión está en `type`; tú controlas cuándo subir.
- [ ] No declarar `code_execution` junto a `web_search/web_fetch_20260209`.
- [ ] Errores vienen como bloques, no excepciones.
- [ ] Web fetch es caro en tokens: usa `max_uses` y `allowed_domains`.
- [ ] Para mostrar la respuesta: filtra `text`. Para continuar la conversación: devuelve `response.content` completo.
