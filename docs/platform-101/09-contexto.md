# Lección 9 — Gestión del contexto

[← Anterior](08-mcp.md) · [Índice](README.md) · [Siguiente: Managed Agents →](10-managed-agents.md)

## Objetivo

Entender qué es la ventana de contexto, qué ocupa espacio en ella y cómo la manejan los cuatro patrones de Anthropic (contexto *just-in-time*, compactación, caché y memoria). Validar cómo funciona la compactación y cuánto conserva.

## Qué es el contexto

El contexto es **todo lo que Claude recibe en un request**. La API no guarda estado entre llamadas, así que cada request vuelve a enviar todo.

| Pieza | Qué es | Cómo se comporta |
|---|---|---|
| `tools` | Definiciones de herramientas (nombre, descripción y schema) | Se envían completas **en cada request**, se usen o no |
| `system` | Rol, reglas y estilo con autoridad de operador | Fijo durante la sesión |
| `messages` | Historial de turnos `user` y `assistant` | Crece en cada vuelta |
| Resultados de herramientas | `tool_result` y bloques del servidor (búsquedas, fetch) | Suelen ser lo que más pesa en un agente |
| Archivos y skills | PDFs, imágenes, documentos; skills cargadas por niveles | Un PDF pesa mucho; una skill solo su frontmatter hasta que se usa |
| Pensamiento | Bloques `thinking` de turnos anteriores | En los modelos actuales **se conservan** en el historial |
| Salida | Lo que Claude genera, incluido el pensamiento | También ocupa la ventana: entrada + `max_tokens` ≤ ventana |

**Orden interno:** `tools` → `system` → `messages`. Es el orden en que se arma el prefijo y el que usa la caché.

### Cuánto pesa cada pieza (medido con `npm run 101:context`, gratis)

| Configuración | Tokens de entrada |
|---|---|
| Solo la pregunta | 22 |
| + system prompt (1 línea) | 56 (+34) |
| + 2 herramientas pequeñas | 525 (**+469**) |
| + `web_search_20260209` | 6113 (**+5588**) |
| 2 tools + historial de 5 turnos | 628 |

- Dos herramientas pequeñas suman unos 470 tokens porque, al haber herramientas, la API añade un preámbulo de uso de herramientas.
- `web_search` con filtrado dinámico agrega unos 5600 tokens solo por estar declarada, porque incluye el entorno de code execution.
- → **Declara solo las herramientas que vas a usar.**

## Tamaños actuales

| Modelo | Ventana | Salida máx. |
|---|---|---|
| Opus 5.5, Opus 5, Sonnet 5.5, Sonnet 5, Haiku 5.5 | **1M** | 128K |
| Haiku 4.5 | 200K | 64K |

- Si la entrada **sola** supera la ventana → `400 prompt is too long`.
- Si la entrada cabe pero se llena mientras Claude genera → `stop_reason: "model_context_window_exceeded"`, que hay que manejar como un corte.
- Un millón de tokens no significa "mételo todo": cuanto más contexto, más costo y latencia, y menos precisión para encontrar lo relevante (*context rot*).

## Qué cambió en las versiones recientes

1. **Ventana de 1M por defecto** en todos los modelos 5.x, sin recargo por contexto largo.
2. **El pensamiento se conserva entre turnos** (Opus 4.5+, Sonnet 4.6+, Haiku 5.5). Antes se descartaba al llegar un mensaje normal del usuario.
3. **El historial queda "sellado"** (Opus 5.5, Sonnet 5.5, Fable). Cada bloque de pensamiento queda ligado al prefijo `system` + `tools` + mensajes anteriores. Si editas el pasado (cambias el system, quitas una tool, borras un turno del medio), las cuentas nuevas (creadas a partir del 2026-08-31) reciben un **400**. → **Trata el historial como append-only.**
4. **Formas append-only de cambiar cosas a mitad de sesión:**
   - Un mensaje `{ role: "system", content: "..." }` **dentro de `messages`**, en vez de editar el `system` de arriba. No rompe la caché.
   - Bloques `tool_addition` y `tool_removal` (beta) en vez de cambiar `tools[]`.
5. **Caché más barata:** la lectura cuesta 0.05× en Opus 5.5 y Sonnet 5.5 (0.1× en el resto), y el mínimo para cachear es 512 tokens en los modelos nuevos.
6. **Compactación en el servidor** (beta), y ahora también compactación bajo demanda (`compact-2026-09-04`).

## Los cuatro patrones

| Patrón | Tipo | Qué resuelve |
|---|---|---|
| **Just-in-time** | Diseño | No precargar nada: Claude trae lo que necesita con herramientas (buscar, leer el archivo, `defer_loading` + tool search) |
| **Compactación** | API | Resume el historial cuando se acerca al límite |
| **Caché de prompt** | API | Hace **más barato y rápido** reenviar el mismo prefijo, pero **no reduce el tamaño** |
| **Memoria** | API (memory tool) / diseño | Persiste lo importante **entre sesiones** en archivos |

Complementos: **context editing** (`clear_tool_uses_20250919`, `clear_thinking_20251015`) **borra** resultados de herramientas y pensamiento viejos sin resumir.

### Caché: lo que se suele confundir
- Cachea el **prefijo** (`tools` → `system` → mensajes) hasta el `cache_control`.
- La lectura cuesta ~0.1× (0.05× en Opus 5.5 y Sonnet 5.5); la escritura cuesta 1.25× con TTL de 5 minutos y 2× con TTL de 1 hora.
- Cualquier cambio en el prefijo la invalida desde ese punto: editar el system, cambiar tools, cambiar thinking o effort, **compactar**.

## Compactación (práctica: `npm run 101:compaction`)

```ts
client.beta.messages.create({
  betas: ["compact-2026-01-12"],
  model: "claude-opus-5-5",
  max_tokens: 16000,
  context_management: {
    edits: [{
      type: "compact_20260112",
      trigger: { type: "input_tokens", value: 50_000 },   // por defecto 150K
      instructions: "Conserva literalmente cada decisión D-xx…", // opcional; REEMPLAZA el prompt por defecto
      // pause_after_compaction: true  → devuelve el bloque antes de seguir
    }],
  },
  messages,
});
// devolver response.content COMPLETO: el bloque `compaction` debe viajar en los siguientes requests
```

Modelos: Opus 5.5, Opus 5, Opus 4.6–4.8, Sonnet 4.6, Fable. **No** Haiku.

### Resultado (10 decisiones escondidas en ~56K tokens de logs)

| | Resumen | Entrada después | Decisiones recuperadas |
|---|---|---|---|
| Prompt por defecto | 1930 caracteres | 56 341 → **938** | 10/10 |
| `instructions` propias | 1377 caracteres | 56 375 → **710** | 10/10 |

- Los hechos concretos se conservaron palabra por palabra; el ruido quedó en una línea.
- **El resumen interpreta:** corrigió por iniciativa propia una respuesta anterior ("'nada crítico' fue demasiado tajante"). Ese juicio entra al contexto como si fuera un hecho.
- Es una llamada aparte que se cobra: lee todo una vez (aparece en `usage.iterations` con `type: "compaction"`).
- La prueba es fácil (hechos con código D-xx). En la vida real se pierde lo que nadie marcó como importante: los porqués, las alternativas descartadas, los matices.

### ¿Compactar o empezar de cero con memoria y docs?

| Situación | Mejor opción |
|---|---|
| Tarea viva a medias (un agente en bucle, una investigación) | **Compactar** |
| Terminaste una unidad de trabajo | **Empezar de cero** con docs y memoria actualizados |
| Conocimiento duradero (decisiones, preferencias) | **Memoria o docs**, nunca solo el resumen |

Lo que escribes tú lo eliges y lo revisas. La compactación es un respaldo, no un reemplazo de la documentación.

## Para recordar
- [ ] Contexto = tools + system + mensajes + resultados + archivos + pensamiento, **en cada request**.
- [ ] Entrada + `max_tokens` debe caber en la ventana (1M en los modelos 5.x).
- [ ] Declara solo las herramientas que uses (`web_search` agrega ~5.6K tokens).
- [ ] El historial es append-only: para cambiar reglas a mitad de sesión, usa un mensaje `role: "system"` dentro de `messages`.
- [ ] La caché abarata, no achica. Compactar invalida la caché.
- [ ] `instructions` reemplaza el prompt de compactación: pide todo lo que quieras conservar.
- [ ] Al terminar una unidad de trabajo, actualiza docs y memoria y empieza de cero.
