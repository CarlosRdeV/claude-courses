# Lección 12 — Construyendo con Claude Code

[← Anterior](11-primer-agente-gestionado.md) · [Índice](README.md)

## Objetivo

Partir de un archivo con stubs (`getWeather` y `run`) y llegar a código funcional con **un solo prompt** en Claude Code, apoyado en la skill `claude-api`.

## El punto de partida

`src/platform-101/weatherStub.ts` con dos stubs tipados:

```ts
export function getWeather(city: string): Weather { throw new Error("Not implemented"); }
export async function run(prompt: string): Promise<string> { throw new Error("Not implemented"); }
```

Los **tipos** sirven de especificación: Claude Code completa el código para que los cumpla.

## Un buen prompt hace tres cosas

| Regla | Ejemplo usado |
|---|---|
| 1. Nombrar el **archivo** | `src/platform-101/weatherStub.ts` |
| 2. Nombrar el **patrón** | "tool runner del SDK de TypeScript (`betaZodTool` + `client.beta.messages.toolRunner`)" |
| 3. Nombrar el **estado final** | "llama a run(...), ejecútalo con tsx usando .env.local y confirma que la respuesta incluye ambas ciudades" |

```
En src/platform-101/weatherStub.ts implementa getWeather con datos simulados y run usando el
tool runner del SDK de TypeScript (betaZodTool + client.beta.messages.toolRunner).
Al final del archivo llama a run("¿Qué clima hace en Lima y en Madrid?"), ejecútalo
con tsx usando .env.local y confirma que la respuesta incluye ambas ciudades.
```

**La regla 3 es la más importante.** Le da a Claude Code una forma de **verificar** su propio trabajo: ejecutar, leer el error, corregir y volver a ejecutar. Es el mismo principio que la rúbrica de un outcome (lección 10).

## Lo que pasó (ciclo de ejecutar, error y corregir)

1. Primera versión con `await runner.done()` → `Warning: Detected unsettled top-level await` (la promesa nunca se resolvía).
2. Diagnóstico: se revisaron `src/platform-101/toolRunnerAgent.ts` (lección 4) y los tipos del SDK.
3. Corrección: `runUntilDone()` → funcionó:
   ```
   -> get_weather(Lima)
   -> get_weather(Madrid)
   - Lima: 19 °C y nublado.
   - Madrid: 8 °C y despejado.
   ```

Si el prompt hubiera dicho solo "implementa", el código con `done()` habría pasado la revisión de tipos y **el error lo habrías encontrado tú** al ejecutarlo.

## ⚠️ Trampa: `done()` vs `runUntilDone()`

| Método | ¿Ejecuta el bucle? | Cuándo usarlo |
|---|---|---|
| `await runner.runUntilDone()` | ✅ Sí | Solo quieres la respuesta final |
| `await runner` | ✅ Sí (equivale a `runUntilDone()`) | Igual, más corto |
| `for await (const msg of runner)` + `await runner.done()` | ✅ El `for await` ejecuta y `done()` da el mensaje final | Quieres ver cada vuelta del bucle |
| `await runner.done()` **solo** | ❌ Nunca se resuelve | Nunca |

En la lección 4 funcionaba porque había un `for await` antes del `done()`.

## La skill `claude-api`

- Viene integrada en Claude Code. Se activa **sola** cuando detecta `@anthropic-ai/sdk` (o cuando mencionas Claude/Anthropic), o a mano con `/claude-api`.
- **Para qué sirve:** el modelo tiene una fecha de corte y la API cambia rápido. La skill trae documentación actualizada (modelos, betas, firmas del SDK) para no adivinar nombres de métodos.
- En este curso aportó, por ejemplo: los IDs de modelos actuales, `compact-2026-01-12`, los tipos de Managed Agents, el aviso de que `disabled` da 400 en Sonnet 5.5 y los límites de caché.
- Subcomandos útiles: `/claude-api migrate` (pasar a un modelo nuevo), `/claude-api cost-optimize` (revisar costos), `/claude-api build-eval` (crear un eval).

## Lección 4 vs. lección 12

| | Lección 4 | Lección 12 |
|---|---|---|
| Código | Tú traías el del curso y se traducía | Tú describes y Claude Code genera |
| Verificación | Ejecutabas y revisabas tú | Claude Code ejecuta y corrige |
| Tu rol | Escribir y traducir | Especificar (archivo, patrón, estado final) y revisar |

## Para recordar
- [ ] Prompt = archivo + patrón + estado final verificable.
- [ ] Los tipos y los stubs son una especificación; dale a Claude Code algo que pueda ejecutar.
- [ ] "Ejecútalo y confirma X" convierte un prompt en un bucle de autocorrección.
- [ ] `runUntilDone()` o `await runner`; `done()` solo si hay un `for await` antes.
- [ ] La skill `claude-api` trae la documentación actualizada del SDK: úsala con `/claude-api`.
