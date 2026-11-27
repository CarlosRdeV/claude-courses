# Lección 11 — Crea tu primer agente gestionado

[← Anterior](10-managed-agents.md) · [Índice](README.md) · [Siguiente: Construyendo con Claude Code →](12-construyendo-con-claude-code.md)

> Es la versión mínima de Managed Agents. Si la lección 10 se sintió pesada, **empieza por aquí** y luego vuelve a la 10, que agrega outcome, archivos, budget, memoria y multiagente sobre este mismo esqueleto.

## Objetivo

Recorrer las cuatro primitivas en orden con la tarea más pequeña posible: crear un archivo en el sandbox, contar sus líneas y reportar el resultado.

## Las cuatro primitivas (en orden)

| # | Primitiva | Qué es | Frecuencia |
|---|---|---|---|
| 1 | **Agent** | La "persona": modelo + system prompt + herramientas | Una vez (reutilizable) |
| 2 | **Environment** | Dónde corre: nube o self-hosted, red | Una vez |
| 3 | **Session** | Una ejecución del agente dentro del entorno (la unidad de trabajo) | Cada tarea |
| 4 | **Events** | Todo lo que entra y sale: mensajes, herramientas, resultados, estado | Durante la sesión |

```
Tu app ──events.send──► Session ──► Environment (contenedor)
   ▲                       │
   └──── events.stream ◄───┘   (agent.message, agent.tool_use, session.status_idle…)
```

## El código (`npm run 101:agent:lines` → `src/platform-101/managed/lineCounter.ts`)

```ts
// 1) Agent
const agent = await client.beta.agents.create({
  name: "Line Counter",
  model: "claude-opus-5",
  system: "You are a helpful agent that completes small file tasks.",
  tools: [{ type: "agent_toolset_20260401", default_config: { enabled: true } }],
});

// 2) Environment
const environment = await client.beta.environments.create({
  name: "line-counter-env",
  config: { type: "cloud", networking: { type: "limited" } }, // sin allowed_hosts = sin red
});

// 3) Session
const session = await client.beta.sessions.create({
  agent: agent.id, environment_id: environment.id, title: "Count lines demo",
});

// 4) Abrir el stream PRIMERO y luego enviar el inicio
const stream = await client.beta.sessions.events.stream(session.id);
await client.beta.sessions.events.send(session.id, {
  events: [{ type: "user.message", content: [{ type: "text", text: "Create a file in the temp directory, count its lines, and report back." }] }],
});

// 5) Consumir el stream
for await (const event of stream) {
  if (event.type === "agent.message") { /* texto de Claude */ }
  else if (event.type === "agent.tool_use") { /* qué herramienta eligió */ }
  else if (event.type === "session.status_idle") {
    if (event.stop_reason.type !== "requires_action") break; // end_turn = terminó
  }
}
```

**Python → TypeScript:** en TypeScript no hay bloque `with`. Primero `await events.stream()`, después `events.send()`, y luego el `for await`.

## Resultado

```
[tool] write {"file_path":"/tmp/sample.txt", ...}
[tool] bash  {"command":"wc -l < /tmp/sample.txt && ls -l /tmp/sample.txt"}
Line count: 5
--- Agent done (stop_reason: end_turn) ---
Costo: $0.07 | activo 6.4 s | in=4 out=281 cache_read=9334
```

Casi todo el costo es la **parte fija** de cada sesión: el system prompt y las herramientas que inyecta la plataforma, unos 9.3K tokens que se cachean solos. La tarea en sí fueron 281 tokens de salida.

## Validación del curso

| Afirmación / código del curso | Resultado |
|---|---|
| Habilitado por defecto, sin acceso especial | ✅ Funciona con la API key normal |
| Abrir el stream antes de enviar | ✅ Necesario: el stream no repite eventos anteriores |
| Las herramientas no piden permiso | ✅ La política por defecto del toolset es `always_allow` |
| `default_config: { enabled: true }` | ⚠️ También activa `web_search` y `web_fetch`. Con red `limited` sin hosts no llegan a nada, pero sus definiciones ocupan contexto → desactívalas si no las usas |
| Crea el agente y el entorno en cada ejecución | ⚠️ Cada ejecución deja un agente nuevo en la Console. Nuestra versión los guarda en `.line-counter.json` y los reutiliza |
| "Se detiene en el primer idle" | 🟡 Vale para la demo. En una app real: salir solo si `stop_reason` **no** es `requires_action` |

- El archivo `/tmp/sample.txt` **desapareció con el contenedor**. Para conservar algo, el agente debe escribirlo en `/mnt/session/outputs/` (ver lección 10).

## Stop reasons del idle

| `stop_reason.type` | Significado | Qué hacer |
|---|---|---|
| `end_turn` | Terminó su turno (o lo interrumpiste) | Leer el resultado / enviar otro mensaje |
| `requires_action` | Una herramienta espera tu respuesta (custom tool o permiso) | Responder con `user.custom_tool_result` o `user.tool_confirmation` |
| `budget_reached` | Llegó al tope de gasto (si definiste `budget`) | Subir o quitar el budget para continuar |

## De aquí a la lección 10

| Agregar… | Para… |
|---|---|
| `resources` (archivos o repo) | Que el agente trabaje sobre tus datos |
| `budget` | Poner un tope de gasto |
| `user.define_outcome` + rúbrica | Que un evaluador independiente revise hasta aprobar |
| `/mnt/session/outputs/` + `files.list` | Recuperar los entregables |
| Memory store, multiagente, custom tools, `always_ask` | Los ejemplos 2 y 3 |

## Para recordar
- [ ] Orden: Agent → Environment → Session → Events.
- [ ] Agent y Environment se crean una vez; se reutilizan sus IDs.
- [ ] Stream primero, `send` después. `events` siempre en plural.
- [ ] Tres eventos básicos: `agent.message`, `agent.tool_use`, `session.status_idle`.
- [ ] Revisa `stop_reason` en el idle antes de dar el trabajo por terminado.
- [ ] El contenedor es desechable: lo que importa va a `/mnt/session/outputs/`.
