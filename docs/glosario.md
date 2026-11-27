# Glosario e ideas transversales

[← Índice general](../README.md)

Compartido por todos los cursos. Cada curso nuevo **amplía** este archivo en lugar de crear su propio glosario. Indica de qué curso viene cada término nuevo si no es obvio.

## Ideas transversales

Lo que se repite en todas las lecciones (todas provienen de Platform 101).

1. **La API no tiene memoria.** Cada llamada reenvía el historial completo; los tokens de entrada crecen en cada vuelta.
2. **El pensamiento cuesta y ocupa `max_tokens`.** Los modelos actuales piensan por defecto: usa `max_tokens` alto (≈16 000).
3. **Siempre revisa `stop_reason`.** `end_turn` = terminó; `tool_use` = te toca ejecutar; `max_tokens` = cortado; `refusal` = rechazó; `pause_turn` = reenvía para continuar.
4. **Claude nunca ejecuta tus herramientas.** Solo pide; tu código (o el servidor de Anthropic, en las herramientas de servidor) ejecuta.
5. **El modelo más barato que cumpla es el correcto.** Mide con ejemplos reales antes de pagar por uno más grande.
6. **El historial es append-only.** Agrega, no edites el pasado: mantiene la caché y evita el 400 por pensamiento sellado.
7. **Escala el agente solo cuando haga falta.** Una llamada → bucle propio → Tool Runner → Managed Agents → multiagente. Cada nivel cuesta más y delega más.

## Glosario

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
