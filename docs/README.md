# Claude Platform 101 — Índice de notas

Notas de estudio del curso, una por lección. Cada archivo resume conceptos, decisiones y "trampas" encontradas al hacer la práctica, para repasar sin volver a ejecutar nada.

## Progreso

| # | Lección | Estado | Notas | Código |
|---|---|---|---|---|
| 1 | Primera llamada a la API | ✅ Completada | [01-primera-llamada.md](01-primera-llamada.md) | `src/CodeReviewer.ts`, `src/index.ts` |
| 2 | Elegir el modelo correcto | ✅ Completada | [02-elegir-modelo.md](02-elegir-modelo.md) | `src/compareModels.ts` |
| 3 | Tu primer agente (bucle de herramientas) | ✅ Completada | [03-primer-agente.md](03-primer-agente.md) | `src/weatherAgent.ts` |
| 4 | Herramientas y Tool Runner | ✅ Completada | [04-herramientas-y-tool-runner.md](04-herramientas-y-tool-runner.md) | `src/twoToolsAgent.ts`, `src/toolRunnerAgent.ts` |
| 5 | Pensamiento (thinking) y effort | ✅ Completada | [05-pensamiento.md](05-pensamiento.md) | `src/thinkingLab.ts` |
| 6 | Herramientas del servidor | ✅ Completada | [06-herramientas-del-servidor.md](06-herramientas-del-servidor.md) | `src/serverTools.ts` |
| 7 | Skills (habilidades) | ✅ Completada | [07-skills.md](07-skills.md) | `skills/status-report-skill/`, `src/skills/` |
| 8 | MCP (Model Context Protocol) | ✅ Completada | [08-mcp.md](08-mcp.md) | `src/mcpConnector.ts` |
| 9 | Gestión del contexto | ✅ Completada | [09-contexto.md](09-contexto.md) | `src/contextAnatomy.ts`, `src/compaction.ts` |
| 10 | Claude Managed Agents (💡 empieza por la 11, que es más sencilla) | ✅ Completada | [10-managed-agents.md](10-managed-agents.md) | `src/managed/`, `site/` |
| 11 | Crea tu primer agente gestionado | ✅ Completada | [11-primer-agente-gestionado.md](11-primer-agente-gestionado.md) | `src/managed/lineCounter.ts` |
| 12 | Construyendo con Claude Code | ✅ Completada | [12-construyendo-con-claude-code.md](12-construyendo-con-claude-code.md) | `src/weatherStub.ts` |
| 13 | Quiz final | ⏳ Pendiente (sin práctica) | — | — |

**Dónde me quedé:** 🎓 terminé todas las lecciones prácticas (1–12). Solo falta el quiz final. Para repasar, lee las secciones "Para recordar" de cada nota y las ideas transversales de abajo.

## Comandos del proyecto

| Comando | Qué ejecuta | Costo aprox. |
|---|---|---|
| `npm start` | Revisor de código (lección 1) | < $0.01 |
| `npm run compare` | Comparación Haiku / Sonnet / Opus (lección 2) | ~$0.06 |
| `npm run weather` | Agente de clima, bucle manual (lección 3) | < $0.01 |
| `npm run two-tools` | Dos herramientas, bucle manual (lección 4) | < $0.01 |
| `npm run runner` | Dos herramientas con Tool Runner + Zod (lección 4) | < $0.01 |
| `npm run thinking` | Validación de thinking/effort en 5 modelos (lección 5) | ~$0.10 |
| `npm run server-tools` | Web search, code execution, web fetch (lección 6) | ~$0.40 |
| `npm run skill:create` | Sube la skill a Anthropic, una sola vez (lección 7) | gratis |
| `npm run skill:use` | Genera el reporte con la skill (lección 7) | ~$0.12 |
| `npm run mcp` | Conector MCP con DeepWiki: descubrir, allowlist, uso real (lección 8) | ~$0.10 |
| `npm run context` | Cuánto pesa cada pieza del contexto, con countTokens (lección 9) | gratis |
| `npm run compaction` | Compactación por defecto vs. con `instructions` (lección 9) | ~$0.50 |
| `npm run agent:setup` | Crea el environment y el agent de Managed Agents, una sola vez (lección 10) | gratis |
| `npm run agent:ticket "texto"` | Una sesión por ticket con outcome y rúbrica, tope de $1 (lección 10) | ~$0.25 |
| `npm run agent:lines` | Primer agente gestionado: crear un archivo y contar sus líneas (lección 11) | ~$0.07 |
| `npm run weather:stub` | Stubs completados por Claude Code con un prompt (tool runner) (lección 12) | < $0.01 |
| `npm run typecheck` | Revisión de tipos TypeScript | gratis |

## Ideas transversales (lo que se repite en todas las lecciones)

1. **La API no tiene memoria.** Cada llamada reenvía el historial completo; los tokens de entrada crecen en cada vuelta.
2. **El pensamiento cuesta y ocupa `max_tokens`.** Los modelos actuales piensan por defecto: usa `max_tokens` alto (≈16 000).
3. **Siempre revisa `stop_reason`.** `end_turn` = terminó; `tool_use` = te toca ejecutar; `max_tokens` = cortado; `refusal` = rechazó; `pause_turn` = reenvía para continuar.
4. **Claude nunca ejecuta tus herramientas.** Solo pide; tu código (o el servidor de Anthropic, en las herramientas de servidor) ejecuta.
5. **El modelo más barato que cumpla es el correcto.** Mide con ejemplos reales antes de pagar por uno más grande.
6. **El historial es append-only.** Agrega, no edites el pasado: mantiene la caché y evita el 400 por pensamiento sellado.
7. **Escala el agente solo cuando haga falta.** Una llamada → bucle propio → Tool Runner → Managed Agents → multiagente. Cada nivel cuesta más y delega más.

## Glosario rápido

| Término | Significado |
|---|---|
| `messages` | Lista de turnos `user` / `assistant` que forman la conversación |
| `system` | Instrucciones de rol/estilo para el modelo |
| `content` (respuesta) | Arreglo de bloques: `text`, `thinking`, `tool_use`, `server_tool_use`, resultados… |
| `stop_reason` | Por qué paró el modelo |
| `usage` | Tokens de entrada/salida consumidos (lo que se cobra) |
| `tool_use` / `tool_result` | Claude pide una herramienta / tú le devuelves el resultado |
| `tool_use_id` | Une cada resultado con su pedido |
| Tool Runner | Helper de la SDK que ejecuta el bucle de agente por ti |
| `effort` | Cuánto esfuerzo/pensamiento invierte el modelo (`low` → `max`) |
| Eval | Conjunto de ejemplos con respuesta esperada para medir calidad |
| Skill | Carpeta con `SKILL.md` (procedimiento, reglas, contexto) y scripts opcionales; se carga por niveles |
| `container` | Entorno de code execution donde corren las skills y el código |
| MCP | Protocolo para conectar Claude a servicios externos; el proveedor mantiene el servidor |
| `mcp_toolset` | Configura qué herramientas de un servidor MCP puede usar Claude (allowlist/denylist) |
| Ventana de contexto | Máximo de tokens (entrada + salida) por request; 1M en los modelos 5.x |
| Compactación | Resumen del historial en el servidor; llega como un bloque `compaction` |
| Caché de prompt | Reutiliza el prefijo a menor costo; no reduce el tamaño del contexto |
| Managed Agents | Anthropic corre el bucle del agente y el contenedor; tú creas agente, entorno y sesiones |
| Session | Una ejecución: agente + entorno + archivos + budget, en su propio contenedor |
| Outcome | Tarea con rúbrica; un evaluador independiente revisa hasta `satisfied` o `max_iterations` |
| Memory store | Archivos con versiones fuera del contenedor, montados en `/mnt/memory/` |
| Multiagente | Coordinador que delega en especialistas, cada uno con su propio contexto y los archivos compartidos |
| Skill `claude-api` | Skill integrada en Claude Code con documentación actualizada del SDK; se activa sola o con `/claude-api` |
