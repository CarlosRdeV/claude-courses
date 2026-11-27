# Lección 10 — Claude Managed Agents

[← Anterior](09-contexto.md) · [Índice](README.md) · [Siguiente: Primer agente gestionado →](11-primer-agente-gestionado.md)

> 💡 **¿Primera vez con Managed Agents?** Lee antes la [lección 11](11-primer-agente-gestionado.md): es el mismo esqueleto (Agent → Environment → Session → Events) con una tarea mínima y sin outcome, archivos ni budget.
>
> La lección que integra todo: bucle de agente (3–4), herramientas del servidor (6), skills (7), MCP (8) y gestión del contexto y memoria (9), ahora corriendo en la nube de Anthropic.

## Objetivo

Entender cómo Anthropic ejecuta el bucle del agente **y** el sandbox donde corren las herramientas: tú configuras el agente y el entorno, y tu aplicación solo inicia sesiones y escucha eventos. Correr una versión del ejemplo del Kanban que entre en el presupuesto y analizar los ejemplos de memoria y de multiagente.

## Qué cambia respecto a lo anterior

| | Lecciones 3–4 (bucle propio / Tool Runner) | Managed Agents |
|---|---|---|
| Quién corre el bucle | Tu proceso | Anthropic |
| Dónde corren bash y los archivos | En ninguna parte (las herramientas eran funciones tuyas) | Un contenedor aislado por sesión |
| Cómo interactúas | `messages.create` en bucle | Creas la sesión → envías eventos → escuchas el stream |
| Estado | Tú reenvías el historial | Lo guarda la sesión (historial y archivos) |
| Contexto | Lo administras tú | La plataforma cachea y compacta |

Analogía: es como tener **"un Claude Code en la nube"**, con tu configuración, que tu código lanza por API, muchas veces y en paralelo.

## Las piezas

```
Environment  → DÓNDE trabaja (contenedor: paquetes, red)            ─┐ se crean UNA vez
Agent        → QUIÉN trabaja (modelo, system, herramientas, permisos) ─┘ (con versiones)
Session      → UNA jornada (agent + environment + archivos + budget)   ← cada tarea
Outcome      → LA tarea (descripción + rúbrica + max_iterations)       ← dentro de la sesión (opcional)
Events       → el stream en tiempo real (mensajes, tool_use, evaluaciones, costo)
```

### "Persona" = el perfil del Agent
No es una persona humana: es **quién es el agente y cómo se comporta**. Es como el perfil de un puesto de trabajo.

| Campo | Responde a |
|---|---|
| `system` | ¿Quién es? ¿Qué reglas sigue? |
| `model` | ¿Con qué inteligencia trabaja? |
| `tools` | ¿Qué puede hacer? (`agent_toolset_20260401`: bash, read, write, edit, glob, grep, web) |
| `permission_policy` | ¿Pide permiso (`always_ask`), actúa directo (`always_allow`) o decide según el caso (`auto`)? |

- Un agente sirve para **un tipo** de trabajo y atiende muchas sesiones distintas.
- Para cambiarlo, se **actualiza** (sube a v2, v3…), no se crea otro. Las sesiones fijan la versión con la que empezaron.

### Dónde vive cada límite
- `budget` → en la **sesión**: tope en dólares para todo lo que ocurre en ese contenedor.
- `max_iterations` → en el **outcome**: cuántas veces el evaluador revisa esa tarea (3 por defecto, máximo 20).

## Costo

| Concepto | Precio |
|---|---|
| Tokens | Precio de lista del modelo (igual que en la API) |
| Sesión activa (`running`) | **$0.08 por hora** |
| Web search | $10 por 1000 búsquedas |

- Crear agentes y entornos **no cuesta nada**: solo guarda configuración.
- Una sesión en `idle` no cobra tiempo.
- **Protección:** `budget: { type: "limit", max_list_cost: { amount: "100", currency: "USD" } }` (centavos, como texto). Al llegar al tope, la sesión se **pausa** (`budget_reached`) sin perder nada.

## Práctica: el Kanban en versión económica

### Qué se recortó del curso

| Curso | Nuestra versión | Por qué |
|---|---|---|
| Lighthouse + Puppeteer | Sin paquetes y sin internet | Chrome headless es pesado |
| Repositorio de GitHub montado | 4 archivos en `site/` subidos con la Files API | Sin token ni repositorio |
| "Lighthouse > 90" | Rúbrica que se verifica leyendo el HTML | El evaluador no necesita navegador |
| Opus, muchas iteraciones | Sonnet 5.5, `max_iterations: 2` | Menos de la mitad del costo |
| Sin tope | `budget` de $1 | Seguro contra sorpresas |

### Qué hace el código

**`npm run 101:agent:setup`** (una vez, gratis) → `src/platform-101/managed/setup.ts`
1. `environments.create`: contenedor `cloud` con `networking: limited` y sin hosts (sin internet).
2. `agents.create`: Sonnet 5.5, system de "ingeniero de rendimiento web", toolset sin web, `always_allow` (es seguro porque el contenedor está aislado y no tiene red).
3. Guarda los IDs en `.managed-agent.json`.

**`npm run 101:agent:ticket "texto"`** (cada ticket) → `src/platform-101/managed/kanbanTicket.ts`
1. `files.upload` de los archivos del sitio.
2. `sessions.create` con agent v1, el entorno, `resources` (los archivos) y `budget`. Anthropic levanta un contenedor nuevo.
3. Abre `events.stream` **antes** de enviar nada (stream-first).
4. `events.send` con **`user.define_outcome`** (descripción + rúbrica). No hace falta `user.message`.
5. A partir de ahí, **tu código no ejecuta nada**: Claude decide → la herramienta corre en el contenedor → evaluador → corrección. Tu código solo escucha.
6. Al llegar a `idle`: `sessions.retrieve` (costo) y `files.list({scope_id})` + `download` de `/mnt/session/outputs/`.

### Resultado

| | |
|---|---|
| Iteración 0 | `needs_revision`: el archivo se llamaba `CAMBIOS.md` en vez de `CHANGES.md`, no había CSS inline y faltaban width/height |
| Iteración 1 | `satisfied` |
| Costo | **$0.23** (136 s activos ≈ $0.003; el resto fueron tokens: 210K de lectura de caché y 10.5K de salida) |

→ El tiempo de sesión casi no cuenta; **lo que se paga son los tokens**. El evaluador sí es estricto con la rúbrica.

### ⚠️ Trampas encontradas
1. **Los archivos montados quedan en `/mnt/session/uploads/<mount_path>`** y son de **solo lectura**, no en el `mount_path` que les diste. El agente perdió unos 60 s buscándolos → indícale la ruta real.
2. **`files.list({scope_id})` también lista los archivos que subiste**, y descargarlos da `400 file_not_downloadable` → filtra con `downloadable === false`.
3. Si faltan datos (no había imágenes), el agente **inventa** valores → dale los datos en la descripción.

## Ejemplo 2 (analizado): investigación recurrente con memoria

**¿Dónde se guarda la memoria si el contenedor está aislado?** Lo aislado y desechable es el **contenedor**. La memoria vive **fuera**, en un **memory store** de tu workspace:

```
Memory store (persiste, con versiones)
      │  se monta al crear cada sesión
      ▼
Sesión lunes 1 → contenedor nuevo → /mnt/memory/<nombre>/
Sesión lunes 2 → contenedor nuevo → /mnt/memory/<nombre>/   (lee lo de la semana pasada)
```

- `memoryStores.create({ name, description })`: la `description` se escribe **para el modelo**.
- Se conecta en `resources: [{ type: "memory_store", memory_store_id, access: "read_write" | "read_only", instructions }]`.
- Dentro del contenedor es **una carpeta normal**: el agente usa read, write y grep, sin herramientas especiales. La API avisa al agente en el system prompt.
- Cada cambio crea una **versión inmutable** (`memver_...`) → auditoría, rollback y borrado de datos.
- Límites: 100 KB por memoria (mejor muchos archivos pequeños) y 8 stores por sesión.
- ⚠️ **Nunca guardes credenciales en la memoria** (se vuelven a leer en cada sesión) → usa **vaults**.
- Es la misma idea que `docs/` y la memoria de este proyecto: archivos fuera de la conversación que cada sesión nueva lee.

| Lo que hace | Pieza | Lección |
|---|---|---|
| Correr cada lunes | Scheduled deployment (cron) | Nueva |
| Leer páginas de precios | `web_search` / `web_fetch` del toolset | 6 |
| Análisis en Python | bash/Python en el contenedor | 6 |
| Excel | Skill `xlsx` de Anthropic | 7 |
| Slack / Asana | MCP + tokens OAuth en un **vault** | 8 |
| Recordar la semana pasada | Memory store | 9 |

Cuidado con: el costo de `web_fetch`, la memoria contaminada (un precio mal leído arrastra el error a la semana siguiente) y las acciones externas (usar `always_ask`).

## Ejemplo 3 (analizado): incidentes con multiagente

### Multiagente
```
Sesión (UN contenedor, UN sistema de archivos)
  Coordinador ──► Especialista logs      (thread y contexto propios)
              ├─► Especialista métricas  (thread y contexto propios)
              └─► Especialista red/DNS   (thread y contexto propios)
  todos comparten /workspace; al coordinador solo vuelve el INFORME de cada uno
```
- Cada especialista es un **Agent propio** (modelo, system y herramientas) declarado en el roster del coordinador: `multiagent: { type: "multiagent_20261001", subagents: { predefined_agents: [...] } }`.
- Los threads corren **en paralelo** y son persistentes (el coordinador puede volver a consultar a uno).
- **Sin código de orquestación:** el coordinador recibe herramientas de delegación automáticamente.
- **Por qué (lección 9):** es gestión de contexto. Cada especialista llena **su** ventana de ruido y el coordinador se queda con una ventana limpia para sintetizar.
- **Costo:** cada thread paga los tokens de su modelo (Opus para coordinar, Sonnet o Haiku para leer). Hay un solo `budget` compartido. No se usa para preguntas sueltas, solo para trabajo que se divide en partes independientes.

### Herramienta custom: tu backend dentro del bucle
`agent.custom_tool_use` → la sesión se pausa (`requires_action`) → tu backend consulta el monitoreo **con tus credenciales** → `user.custom_tool_result`. Es el `tool_use`/`tool_result` de la lección 3, pero por eventos.

### Humano en el bucle
La herramienta de Slack con `permission_policy: always_ask` → `evaluated_permission: "ask"` → se muestra el borrador → `user.tool_confirmation { result: "allow" | "deny" }`.
**Regla:** lo que sale hacia afuera y no se puede deshacer espera a un humano.

## Los tres ejemplos

| | 1. Kanban | 2. Investigación | 3. Incidentes |
|---|---|---|---|
| Disparador | Tu backend (ticket) | Cron | Tu backend (alerta) |
| Primer evento | `define_outcome` | Outcome (reporte) | `user.message` (alerta) |
| Agentes | 1 | 1 | Coordinador + 3 |
| Herramientas | Toolset | Web, Python, skill, MCP | **Custom** + MCP |
| Persistencia | — | Memory store | Memory store |
| Humano | Observa | — | **Aprueba** |

Cada ejemplo agrega una capa: **bucle con evaluador → memoria y cron → multiagente, backend propio y aprobación humana**.

## Para recordar
- [ ] Environment y Agent se crean **una vez** (con versiones); se crea una **Session** por tarea.
- [ ] "Persona" = el perfil del agente: `system` + `model` + `tools` + permisos.
- [ ] `budget` va en la sesión; `max_iterations` en el outcome.
- [ ] Abre el stream antes de enviar eventos.
- [ ] Outcome para entregables verificables; `user.message` para conversación y acciones.
- [ ] Los archivos montados van a `/mnt/session/uploads/...` (solo lectura); los entregables a `/mnt/session/outputs/`.
- [ ] El contenedor se tira y la memoria se queda (memory store con versiones; nunca secretos).
- [ ] Multiagente = contexto aislado por especialista; cuesta más, úsalo cuando el trabajo se divide.
- [ ] Las acciones externas sensibles van con `always_ask`.
