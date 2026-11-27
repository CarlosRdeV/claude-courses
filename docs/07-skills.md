# Lección 7 — Skills (habilidades)

[← Anterior](06-herramientas-del-servidor.md) · [Índice](README.md) · [Siguiente: MCP →](08-mcp.md)

## Objetivo

Crear una Skill propia (un generador de reportes de estado diarios), subirla a Anthropic y usarla en una petición para obtener un reporte estructurado, estándar y repetible sin pasar una plantilla en cada llamada.

## Skills vs. Tools

| | Tool | Skill |
|---|---|---|
| Qué aporta | **Acceso** a algo (API, base de datos, clima) | **Cómo** hacer una tarea: procedimiento, reglas, contexto, scripts |
| Qué contiene | `name`, `description`, `input_schema` (+ tu `run`) | Carpeta con `SKILL.md` (+ scripts y archivos opcionales) |
| Quién la ejecuta | Tu código (o Anthropic, si es del servidor) | Claude, dentro del contenedor de code execution |
| Carga en contexto | **Completa en cada petición** | **Por niveles**, solo lo que necesita |
| Relación | — | Una skill puede usar herramientas |

**Ejemplo personal:** una skill de análisis de vulnerabilidades con tus prioridades ("primero lo expuesto a internet y la autenticación"), la arquitectura interna del sistema para juzgar qué tan explotable es cada hallazgo, y scripts que procesen la salida del escáner.

## Carga por niveles (progressive disclosure)

| Nivel | Qué se carga | Cuándo |
|---|---|---|
| 1 | `name` + `description` del frontmatter | Siempre: así Claude sabe que existe |
| 2 | Cuerpo de `SKILL.md` | Cuando decide usarla (se vio: primer paso `view /skills/.../SKILL.md`) |
| 3 | Scripts y archivos extra | Solo si los necesita (en una corrida leyó el script antes de ejecutarlo, en otra no) |

### ¿Y las tools?
**Sí se cargan completas** (nombre, descripción y schema) en **cada** petición y cuentan como tokens de entrada, aunque no se usen. Con muchas herramientas, usar *tool search* + `defer_loading` para cargarlas bajo demanda.

**Consecuencia:** la `description` del frontmatter es lo único que Claude ve antes de decidir → debe decir **qué hace y cuándo usarla**.

## Estructura de la skill

```
skills/status-report-skill/
├── SKILL.md            # frontmatter (name, description) + procedimiento + reglas + plantilla
└── scripts/
    └── summarize.py    # cuenta entradas por estado y persona → JSON
```

Contenido típico de `SKILL.md`:
- **Procedimiento** paso a paso (guardar el log, ejecutar el script, escribir el reporte).
- **Reglas** (qué estado va en qué sección; palabras como *prod*, *security*, *customer* = prioridad alta 🔴).
- **Plantilla fija** con las secciones en orden.
- **Estilo** (bloqueos antes que lo completado, `- None` si una sección está vacía, sin texto extra).

**Lo exacto lo hace el código:** los conteos salen del script, no de que Claude cuente a mano.

## Flujo en dos pasos

### 1. Crear la skill (una sola vez)
```ts
const skill = await client.skills.create({ display_name: "Status Report Generator", files });
// guardar skill.id → reutilizarlo en cada petición
```
- En TypeScript **no existe `files_from_dir`**: se recorre la carpeta y se sube cada archivo con `toFile(stream, "status-report-skill/SKILL.md")`.
- Todos los archivos deben estar bajo **una sola carpeta** con `SKILL.md` en su raíz.
- La skill queda guardada en tu workspace (persistente, privada); tiene versiones (`latest_version_id`).

### 2. Usarla
```ts
client.messages.create({
  model: "claude-opus-5",
  max_tokens: 16000,
  container: { skills: [{ type: "custom", skill_id, version: "latest" }] },
  tools: [{ type: "code_execution_20250825", name: "code_execution" }],
  messages: [{ role: "user", content: "Generate the daily status report from this log: ..." }],
});
```

## Validación de lo que dice el curso

| Afirmación | Resultado |
|---|---|
| `messages.create` normal, sin header beta | ✅ Funciona (el header `skills-2025-10-02` ya no hace falta) |
| `container.skills` es una lista (varias skills a la vez) | ✅ La respuesta confirma skill y versión cargadas en `response.container.skills` |
| Code execution es obligatorio | ✅ Sin ella → 400 `"skills can only be used when a code execution tool is enabled"` |
| `code_execution_20250825` | ✅ Funciona; `code_execution_20260521` también |

- Dentro del contenedor la carpeta se llama según el `name` del frontmatter (`/skills/status-report-generator/`), no como tu carpeta local.
- `type: "custom"` = tus skills; `type: "anthropic"` = skills de Anthropic (ej. `pptx`, `xlsx`).

## ¿Repetible?

Dos corridas (con versiones distintas de code execution):
- **Iguales**: secciones, orden, cifras (4 completadas / 3 en progreso / 3 bloqueadas), reglas aplicadas (3 bloqueos con 🔴).
- **Varía**: algo de redacción y el orden de elementos dentro de una sección.
- → El **formato** es fijo; el **texto** puede variar levemente. Si un orden importa, dilo explícito en `SKILL.md`.

## Costo

~19 000–25 000 tokens de entrada por reporte con Opus 5 (~$0.12). Pesa el entorno de code execution y los archivos que Claude lee. Mucho más que una llamada simple: úsalo cuando la estandarización lo justifique.

## Para recordar
- [ ] Tool = acceso; Skill = procedimiento + contexto (+ scripts).
- [ ] Tools se cargan completas siempre; skills por niveles.
- [ ] La `description` del frontmatter decide si se usa la skill.
- [ ] Crear una vez, guardar el ID, reutilizar con `version: "latest"`.
- [ ] Code execution es obligatorio para usar skills en la API.
- [ ] Lo que debe ser exacto (conteos, cálculos) → en un script.
