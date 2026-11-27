# Lección 1 — Primera llamada a la API

[← Índice](README.md) · [Siguiente: Elegir el modelo →](02-elegir-modelo.md)

## Objetivo

Configurar un proyecto TypeScript con la SDK oficial de Anthropic y hacer una primera petición: un "revisor de código" que recibe una función con bug y devuelve feedback.

## Configuración del proyecto

| Pieza | Para qué |
|---|---|
| `@anthropic-ai/sdk` | SDK oficial. `new Anthropic()` crea el cliente |
| `.env.local` con `ANTHROPIC_API_KEY=...` | La SDK busca **exactamente** ese nombre de variable |
| `tsx --env-file=.env.local` | Ejecuta TypeScript directo y carga el `.env.local` (Node no lo lee solo) |
| `"type": "module"` en `package.json` | Permite `await` en el nivel superior del archivo |
| `tsconfig.json` estricto | Detecta errores de tipos antes de ejecutar |
| `.gitignore` con `.env*` | Evita subir la API key a git |

### Trampa encontrada
La variable se llamaba `ATP_API_KEY`. La SDK **no** la encuentra: debe llamarse `ANTHROPIC_API_KEY`. El curl funcionaba porque ahí la key se pasa a mano en el header.

## Anatomía de una petición

```ts
client.messages.create({
  model: "claude-sonnet-5-5",   // qué modelo
  max_tokens: 16000,            // tope de tokens de SALIDA (incluye pensamiento)
  system: "Eres un revisor...", // rol / estilo
  messages: [{ role: "user", content: "Review this code: ..." }],
});
```

## Anatomía de la respuesta

- `content`: **arreglo de bloques**, no un string. Hay que filtrar por `block.type === "text"` para obtener el texto (TypeScript obliga a hacerlo).
- `stop_reason`: por qué terminó (`end_turn` normal, `max_tokens` se cortó, `refusal` rechazó).
- `usage`: `input_tokens` y `output_tokens` → es lo que se cobra.

## Conceptos clave

- **¿Se está consumiendo la API key?** Sí: cada llamada devuelve `usage` y se refleja en la consola de Anthropic → Usage. Una revisión corta ≈ 55 tokens de entrada / 190 de salida → fracciones de centavo.
- **El `system` prompt cambia totalmente el resultado.** Se probó un revisor "senior" vs. "un plomero sin experiencia en programación": mismo código, respuestas completamente distintas.
- **Encapsular en una clase** (`CodeReviewer`) permite reutilizar el cliente y cambiar modelo/prompt desde el constructor, algo que se aprovechó en la lección 2.
- **Errores tipados**: la SDK expone `Anthropic.AuthenticationError`, `NotFoundError`, `RateLimitError`, `APIError`… Se capturan con `instanceof`, nunca comparando textos de error.

## Desvío: ¿y en Rust?
- No existe SDK oficial de Rust (sí para Python, TS, Java, Go, Ruby, C#, PHP).
- Se puede usar la API HTTP directa (`reqwest` + `serde`), pero se pierden tipos, reintentos automáticos y helpers (tool runner, streaming…).
- Decisión: seguir en TypeScript para aprender la plataforma.

## Para recordar
- [ ] La key va en `ANTHROPIC_API_KEY`.
- [ ] `content` es un arreglo de bloques.
- [ ] Revisar `stop_reason` antes de confiar en la respuesta.
- [ ] `usage` = costo real de cada llamada.
