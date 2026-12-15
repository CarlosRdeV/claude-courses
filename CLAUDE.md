# Cómo trabajamos en esta carpeta

Espacio de estudio de los cursos de Anthropic (Claude API, agentes, evals…). Varios cursos comparten un solo proyecto de TypeScript. Índice general: `README.md`.

## Idioma y estilo
- Conversación y notas en **español**. Los comentarios del código van en inglés y son breves.
- Las notas explican **conceptos, decisiones y trampas**, no copian salidas completas. Incluye cifras reales medidas (tokens, costo) cuando aporten.

## Flujo por lección
1. El usuario pega la lección (teoría y código, normalmente en Python).
2. **Traducir a TypeScript** (`@anthropic-ai/sdk`, ESM, top-level await) en `src/<curso>/`. Agregar el script npm con el prefijo del curso.
3. **Validar contra la API actual**: usar la skill `claude-api` y los tipos en `node_modules/@anthropic-ai/sdk`. No adivinar firmas. Si el curso dice algo que ya no es cierto, comprobarlo ejecutando y anotarlo (✅ / ⚠️ / ❌).
4. Ejecutar, explicar qué hizo el código (no solo el resultado) y responder las dudas del usuario.
5. Al terminar, **ofrecer** las notas: crear `docs/<curso>/NN-tema.md` (navegación ← anterior · índice · siguiente →, y al final la lista "Para recordar") y actualizar `docs/<curso>/README.md`: tabla de progreso, **"Dónde me quedé"** y comandos con su costo aproximado. Agregar el enlace "Siguiente" en la nota anterior.
6. Agregar los términos nuevos a `docs/glosario.md` (compartido). No crear glosarios por curso.

## Curso nuevo
- Crear `docs/<curso-slug>/README.md` (mismo formato que `docs/platform-101/README.md`) y `src/<curso-slug>/`.
- Elegir un prefijo npm corto (p. ej. `evals:`) y agregar el curso a la tabla de `README.md`.
- Reutilizar el código de cursos anteriores cuando sirva (p. ej. `src/platform-101/compareModels.ts` para evals).

## Costo (la API key es del usuario)
- **Estimar el costo antes de ejecutar** algo que no sea trivial y decirlo. Medir con `countTokens` (gratis) cuando sea posible.
- Recortar las prácticas caras a una versión que entre en el presupuesto y explicar qué se recortó.
- Managed Agents: siempre con `budget` en la sesión. Crear Agent y Environment **una vez** y guardar sus IDs en un `.json` ignorado por git.
- `max_tokens: 16000` por defecto: el pensamiento cuenta para ese límite.

## Convenciones
- Ejecutar con `tsx --env-file=.env.local <archivo>`. Verificar con `npm run typecheck`.
- Modelos: usar el ID que trae el curso si sigue vigente; si no, el actual que indique la skill `claude-api`.
- Las rutas de datos (`skills/`, `site/`, `.*.json`) son relativas a la raíz del proyecto.
- **Nunca** imprimir ni leer en voz alta el contenido de `.env.local`.
- No cambiar el `systemPrompt` por defecto de `src/platform-101/CodeReviewer.ts` (lo personalizó el usuario).
- Git: hacer commit solo cuando el usuario lo pida. No incluir `.env*`, `out/` ni los `.json` de IDs.
- `main` está protegida en GitHub: trabajar en una rama, subirla y que el usuario abra el PR. Cada PR ejecuta el smoke eval (~$0.06 con la clave de CI), salvo que solo cambie documentación (`*.md` o `docs/`): entonces el check pasa sin llamar a la API. Un cambio a los archivos de la eval va en su propio PR.
