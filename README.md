# Cursos de Claude — prácticas y notas

Prácticas en **TypeScript** y notas de estudio en **español** de los cursos de Anthropic. Los ejemplos de los cursos suelen venir en Python: aquí se traducen, se ejecutan y se **validan contra la API actual**. Las diferencias encontradas quedan anotadas en cada lección.

## Cursos

| Curso | Estado | Índice de notas | Código | Prefijo npm |
|---|---|---|---|---|
| Claude Platform 101 | ✅ Terminado (12 lecciones + quiz) | [docs/platform-101/](docs/platform-101/README.md) | `src/platform-101/` | `101:` |
| Introducción a las evaluaciones | ✅ Terminado (4 lecciones + quiz 11/12, insignia) · 🔁 repaso en pausa, falta la reevaluación | [docs/intro-evals/](docs/intro-evals/README.md) | `src/intro-evals/` | `evals:` |
| Uso de herramientas con la Messages API | 🚧 En curso (6/9 lecciones) | [docs/tool-use/](docs/tool-use/README.md) | `src/tool-use/` | `tools:` |

Compartido entre todos los cursos: [glosario e ideas transversales](docs/glosario.md).

Repositorio: https://github.com/CarlosRdeV/claude-courses. La rama `main` está protegida: cada cambio va por PR y debe pasar el **smoke eval** (`.github/workflows/smoke-eval.yml`), que usa el secret `ANTHROPIC_API_KEY` del repositorio y cuesta ~$0.06 por ejecución. Si el PR solo cambia documentación (`*.md` o `docs/`), el check pasa sin llamar a la API.

## Estructura

```
├── README.md            ← este índice general
├── CLAUDE.md            ← instrucciones para Claude Code (cómo trabajamos)
├── docs/
│   ├── glosario.md      ← glosario e ideas transversales (lo amplían todos los cursos)
│   └── <curso>/         ← README.md (progreso + "Dónde me quedé" + comandos) y NN-tema.md
├── src/<curso>/         ← código de las prácticas
├── skills/  site/       ← recursos de las prácticas de Platform 101 (lecciones 7 y 10)
└── out/                 ← salidas descargadas (ignorado por git)
```

## Setup

```bash
npm install
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env.local   # ignorado por git
npm run typecheck
npm run 101:context                                # prueba gratis (countTokens)
```

Todos los scripts siguen el patrón `tsx --env-file=.env.local src/<curso>/<archivo>.ts` y llevan el prefijo del curso (`npm run 101:compare`, …).

## Cómo retomar o empezar un curso

En una conversación nueva de Claude Code, desde esta carpeta:

```
Vamos por el siguiente curso: "<nombre>". Esta es la primera lección: <contenido>
```

```
Seguimos con el curso "<nombre>", lección N: <contenido>
```

Claude lee el `CLAUDE.md` y este README, y sigue el mismo flujo de siempre: practicar → validar → notas → actualizar el índice.

## Recursos creados en la cuenta de Anthropic

Sus IDs se guardan en archivos locales ignorados por git:

| Archivo | Qué guarda | Curso |
|---|---|---|
| `.skill-id.json` | Skill `status-report-generator` | Platform 101, lección 7 |
| `.managed-agent.json` | Environment y Agent "Web Performance Ticket Worker" | Platform 101, lección 10 |
| `.line-counter.json` | Environment y Agent "Line Counter" | Platform 101, lección 11 |

No generan costo mientras no se usan. Archivarlos es **permanente**.
