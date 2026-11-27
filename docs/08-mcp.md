# Lección 8 — MCP (Model Context Protocol)

[← Anterior](07-skills.md) · [Índice](README.md) · [Siguiente: Contexto →](09-contexto.md)

## Objetivo

Conectar Claude a un servidor MCP remoto desde la Messages API, ver qué herramientas descubre, limitar cuáles puede usar y hacer una llamada real.

## Tools vs. Skills vs. MCP

| | Tools | Skills | MCP |
|---|---|---|---|
| Para qué | Tus datos y sistemas (tu DB) | Cómo hacer una tarea (procedimiento) | Servicios externos (Drive, Linear, Slack) |
| Quién lo mantiene | Tú | Tú | Quien publica el servidor |
| Quién lo ejecuta | Tu código | Claude, en el contenedor | Anthropic llama al servidor MCP |
| ¿Bucle de tu parte? | Sí (o Tool Runner) | No | No |

**Por qué MCP:** sin él tendrías que escribir y mantener tu propia integración con la API de Google Drive (y actualizarla cada vez que cambie). Con MCP, el proveedor publica y mantiene el servidor.

**Matiz:** MCP es un **protocolo**, no algo exclusivo de terceros. También puedes publicar tus propios sistemas como servidor MCP si varias apps los usan.

## Anatomía de la petición

```ts
client.beta.messages.create({
  model: "claude-opus-5",
  max_tokens: 16000,
  betas: ["mcp-client-2025-11-20"],
  mcp_servers: [
    { type: "url", url: "https://mcp.linear.app/mcp", name: "linear", authorization_token: process.env.LINEAR_MCP_TOKEN },
  ],
  tools: [{ type: "mcp_toolset", mcp_server_name: "linear" }],
  messages: [{ role: "user", content: "What tools do you have available?" }],
});
```

- **`mcp_servers`**: declara la conexión (tipo, URL, nombre para referirla, token opcional).
- **`mcp_toolset`** en `tools`: qué herramientas de ese servidor puede usar Claude. Por defecto, todas.
- Reglas de validación: cada servidor debe tener **exactamente un** `mcp_toolset`, y el `mcp_server_name` debe coincidir.

## ¿Quién descubre las herramientas?

1. En cada petición, **la API de Anthropic** se conecta al servidor y le pide su lista de herramientas.
2. Se las pasa a Claude como si fueran tools normales (nombre, descripción, schema).
3. **Claude** las lee y decide cuál usar (Claude las ve con prefijo: `deepwiki_ask_wiki_question`).
4. Cuando Claude llama una, **Anthropic** ejecuta la llamada contra el servidor; la respuesta ya trae el resultado.

### Nuevos tipos de bloques

| Bloque | Qué es |
|---|---|
| `mcp_tool_listing` | Lista de herramientas que devolvió el servidor (solo con beta `mcp-client-2026-09-15`) |
| `mcp_tool_use` | Claude llamó una herramienta MCP (`server_name`, `name`, `input`) |
| `mcp_tool_result` | Resultado devuelto por el servidor (`is_error`, `content`) |

## Limitar herramientas

### Allowlist (solo las que necesitas)
```ts
{
  type: "mcp_toolset",
  mcp_server_name: "deepwiki",
  default_config: { enabled: false },
  configs: { ask_wiki_question: { enabled: true } },
}
```

### Denylist (todas menos las peligrosas)
```ts
{ type: "mcp_toolset", mcp_server_name: "calendar", configs: { delete_all_events: { enabled: false } } }
```
Recomendado para asistentes de solo lectura o cuando quieres confirmación humana antes de modificar algo.

### Por qué importa: tokens (medido con DeepWiki)

| Configuración | Tokens de entrada |
|---|---|
| Todas (3 herramientas) | 790 |
| Allowlist con 1 | 522 |
| Allowlist con nombre equivocado (0) | 18 |

Servidores grandes (Slack, Drive) tienen decenas de herramientas y **todas viajan en cada petición**. Alternativa: `defer_loading: true` + tool search para cargarlas bajo demanda.

## ⚠️ Trampa encontrada: nombres en `configs`

Se puso `ask_question` en la allowlist, pero la herramienta real era `ask_wiki_question`:
- **La API no dio error** (solo una advertencia interna).
- Todo quedó desactivado en silencio → Claude dijo "no tengo herramientas" y respondió **de memoria**.

→ Verifica los nombres exactos con una petición de descubrimiento (o el bloque `mcp_tool_listing`) antes de armar la allowlist.

## Si el MCP cambia de versión, ¿Claude se adapta?

**Claude sí; tu código no siempre.**

✅ **Automático:** si el servidor agrega herramientas o cambia schemas/parámetros, la API vuelve a listar en la siguiente petición y Claude ve la versión nueva. Sin cambios de tu parte.

⚠️ **Lo que puede romperse:**
1. **Nombres en tu `configs`**: si el servidor renombra una herramienta, tu allowlist falla en silencio (la trampa de arriba).
2. **Cambios a mitad de conversación**: el historial tiene llamadas con el schema viejo. Con la beta `mcp-client-2026-09-15` la API registra la lista (`mcp_tool_listing`) y la reutiliza; o la fijas tú copiándola al campo `tools` del toolset.
3. **Autenticación**: OAuth, permisos y renovación del token son tu responsabilidad.
4. **Cambios de comportamiento**: misma herramienta, otro resultado → nadie avisa; los evals (lección 2) lo detectan.
5. **El header beta también tiene versión**: `mcp-client-2025-04-04` está deprecado; `2025-11-20` sigue vigente; `2026-09-15` agrega el registro de la lista.

## Limitaciones

- Solo **herramientas** de MCP (no *resources* ni *prompts*; para eso usar tu propio cliente MCP + helpers de la SDK).
- Solo servidores **públicos por HTTP** (Streamable HTTP o SSE); no servidores locales `stdio`.
- Beta (`client.beta.messages`).
- **No cubierto por ZDR**: definiciones y resultados se retienen según la política estándar.
- **Confianza**: el servidor recibe lo que Claude le envía y sus respuestas entran al contexto. Conecta solo servidores confiables.

## Para recordar
- [ ] Tools = lo tuyo; Skills = cómo; MCP = lo de fuera.
- [ ] La API lista las herramientas del servidor en cada petición.
- [ ] Un nombre equivocado en `configs` no da error: desactiva en silencio.
- [ ] Limita con allowlist/denylist para ahorrar tokens y evitar acciones peligrosas.
- [ ] Para conversaciones largas, fija la lista de herramientas (`mcp-client-2026-09-15`).
- [ ] El token OAuth lo obtienes y renuevas tú.
