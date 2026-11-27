# Claude Platform 101 — Índice de notas

[← Índice general](../../README.md)

Notas de estudio del curso, una por lección. Cada archivo resume conceptos, decisiones y "trampas" encontradas al hacer la práctica, para repasar sin volver a ejecutar nada.

## Progreso

| # | Lección | Estado | Notas | Código |
|---|---|---|---|---|
| 1 | Primera llamada a la API | ✅ Completada | [01-primera-llamada.md](01-primera-llamada.md) | `src/platform-101/CodeReviewer.ts`, `src/platform-101/index.ts` |
| 2 | Elegir el modelo correcto | ✅ Completada | [02-elegir-modelo.md](02-elegir-modelo.md) | `src/platform-101/compareModels.ts` |
| 3 | Tu primer agente (bucle de herramientas) | ✅ Completada | [03-primer-agente.md](03-primer-agente.md) | `src/platform-101/weatherAgent.ts` |
| 4 | Herramientas y Tool Runner | ✅ Completada | [04-herramientas-y-tool-runner.md](04-herramientas-y-tool-runner.md) | `src/platform-101/twoToolsAgent.ts`, `src/platform-101/toolRunnerAgent.ts` |
| 5 | Pensamiento (thinking) y effort | ✅ Completada | [05-pensamiento.md](05-pensamiento.md) | `src/platform-101/thinkingLab.ts` |
| 6 | Herramientas del servidor | ✅ Completada | [06-herramientas-del-servidor.md](06-herramientas-del-servidor.md) | `src/platform-101/serverTools.ts` |
| 7 | Skills (habilidades) | ✅ Completada | [07-skills.md](07-skills.md) | `skills/status-report-skill/`, `src/platform-101/skills/` |
| 8 | MCP (Model Context Protocol) | ✅ Completada | [08-mcp.md](08-mcp.md) | `src/platform-101/mcpConnector.ts` |
| 9 | Gestión del contexto | ✅ Completada | [09-contexto.md](09-contexto.md) | `src/platform-101/contextAnatomy.ts`, `src/platform-101/compaction.ts` |
| 10 | Claude Managed Agents (💡 empieza por la 11, que es más sencilla) | ✅ Completada | [10-managed-agents.md](10-managed-agents.md) | `src/platform-101/managed/`, `site/` |
| 11 | Crea tu primer agente gestionado | ✅ Completada | [11-primer-agente-gestionado.md](11-primer-agente-gestionado.md) | `src/platform-101/managed/lineCounter.ts` |
| 12 | Construyendo con Claude Code | ✅ Completada | [12-construyendo-con-claude-code.md](12-construyendo-con-claude-code.md) | `src/platform-101/weatherStub.ts` |
| 13 | Quiz final | ✅ Completado (todas las respuestas correctas) | — | — |

**Dónde me quedé:** 🎓 **curso terminado** (lecciones 1–12 y quiz). Para repasar, lee las secciones "Para recordar" de cada nota y el [glosario](../glosario.md).

## Comandos del curso

| Comando | Qué ejecuta | Costo aprox. |
|---|---|---|
| `npm run 101:start` | Revisor de código (lección 1) | < $0.01 |
| `npm run 101:compare` | Comparación Haiku / Sonnet / Opus (lección 2) | ~$0.06 |
| `npm run 101:weather` | Agente de clima, bucle manual (lección 3) | < $0.01 |
| `npm run 101:two-tools` | Dos herramientas, bucle manual (lección 4) | < $0.01 |
| `npm run 101:runner` | Dos herramientas con Tool Runner + Zod (lección 4) | < $0.01 |
| `npm run 101:thinking` | Validación de thinking/effort en 5 modelos (lección 5) | ~$0.10 |
| `npm run 101:server-tools` | Web search, code execution, web fetch (lección 6) | ~$0.40 |
| `npm run 101:skill:create` | Sube la skill a Anthropic, una sola vez (lección 7) | gratis |
| `npm run 101:skill:use` | Genera el reporte con la skill (lección 7) | ~$0.12 |
| `npm run 101:mcp` | Conector MCP con DeepWiki: descubrir, allowlist, uso real (lección 8) | ~$0.10 |
| `npm run 101:context` | Cuánto pesa cada pieza del contexto, con countTokens (lección 9) | gratis |
| `npm run 101:compaction` | Compactación por defecto vs. con `instructions` (lección 9) | ~$0.50 |
| `npm run 101:agent:setup` | Crea el environment y el agent de Managed Agents, una sola vez (lección 10) | gratis |
| `npm run 101:agent:ticket "texto"` | Una sesión por ticket con outcome y rúbrica, tope de $1 (lección 10) | ~$0.25 |
| `npm run 101:agent:lines` | Primer agente gestionado: crear un archivo y contar sus líneas (lección 11) | ~$0.07 |
| `npm run 101:weather:stub` | Stubs completados por Claude Code con un prompt (tool runner) (lección 12) | < $0.01 |
| `npm run typecheck` | Revisión de tipos TypeScript | gratis |

## Ideas transversales y glosario

Se movieron al glosario global, que comparten todos los cursos: [../glosario.md](../glosario.md).
