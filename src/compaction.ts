import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();
const MODEL = "claude-opus-5-5";
const BETA = "compact-2026-01-12";

// 10 "decisions" hidden in a long, noisy history. After compaction we ask for
// all of them to measure what the summary actually kept.
const DECISIONS = [
  "D-01: el timeout del API gateway queda en 37 segundos",
  "D-02: la base de datos principal será PostgreSQL 16 en la región us-east-2",
  "D-03: el responsable de on-call de pagos es Mariela Ortiz",
  "D-04: el límite de reintentos del webhook es 6 con backoff de 45 s",
  "D-05: se descarta Kafka; usamos SQS FIFO para la cola de órdenes",
  "D-06: la ventana de mantenimiento es el martes de 02:00 a 03:30 UTC",
  "D-07: el bucket de logs retiene 400 días por auditoría",
  "D-08: el feature flag 'checkout-v2' arranca al 15% de tráfico",
  "D-09: el presupuesto mensual de nube tope es 18 400 USD",
  "D-10: la librería de PDFs elegida es pdf-lib, no puppeteer",
];

const SERVICES = ["payments", "orders", "auth", "catalog", "shipping", "search"];
const LEVELS = ["INFO", "INFO", "INFO", "WARN", "DEBUG", "ERROR"];

function noisyLog(turn: number, lines: number): string {
  const out: string[] = [];
  for (let i = 0; i < lines; i++) {
    const n = turn * 1000 + i;
    const svc = SERVICES[n % SERVICES.length];
    const lvl = LEVELS[(n * 7) % LEVELS.length];
    out.push(
      `2026-11-${String((turn % 28) + 1).padStart(2, "0")} 10:${String(i % 60).padStart(2, "0")}:${String((n * 13) % 60).padStart(2, "0")} ${lvl} svc-${svc} req=${(n * 2654435761) % 1_000_000} latency=${(n * 37) % 900}ms status=${[200, 200, 201, 404, 500][n % 5]} user=u${(n * 31) % 5000}`,
    );
  }
  return out.join("\n");
}

function buildHistory(linesPerTurn: number): Anthropic.Beta.BetaMessageParam[] {
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  DECISIONS.forEach((decision, turn) => {
    messages.push({
      role: "user",
      content:
        `Reunión ${turn + 1}. Revisa estos logs del día y anota la decisión que tomamos.\n\n` +
        `${noisyLog(turn, linesPerTurn)}\n\nDecisión tomada hoy → ${decision}`,
    });
    messages.push({ role: "assistant", content: `Anotado: ${decision.split(":")[0]}. Los logs no muestran nada crítico.` });
  });
  return messages;
}

const QUESTION =
  "Lista TODAS las decisiones D-01 a D-10 con su valor exacto, una por línea. " +
  "Si no recuerdas alguna con certeza, escribe 'NO LO SÉ' en lugar de inventar.";

function score(answer: string): number {
  // Check a distinctive token from each decision.
  const keys = ["37", "us-east-2", "Mariela", "45", "SQS", "03:30", "400", "15%", "18", "pdf-lib"];
  const flat = answer.replace(/\s+/g, "");
  return keys.filter((k) => flat.includes(k.replace(/\s+/g, ""))).length;
}

async function run(label: string, edit: Anthropic.Beta.BetaCompact20260112Edit, history: Anthropic.Beta.BetaMessageParam[]) {
  console.log(`\n================ ${label} ================`);
  const messages = [...history, { role: "user" as const, content: QUESTION }];
  const response = await client.beta.messages.create({
    betas: [BETA],
    model: MODEL,
    max_tokens: 16000,
    context_management: { edits: [edit] },
    messages,
  });

  let answer = "";
  for (const block of response.content) {
    if (block.type === "compaction") {
      console.log(`[compaction] resumen de ${block.content?.length ?? 0} caracteres:\n---\n${block.content}\n---`);
    } else if (block.type === "text") {
      answer += block.text;
    }
  }
  console.log(`[text]\n${answer}`);
  console.log(`\nAciertos: ${score(answer)}/10 | stop_reason=${response.stop_reason}`);
  console.log(`usage: ${JSON.stringify(response.usage)}`);
  return response;
}

const linesPerTurn = Number(process.argv[2] ?? 160);
const history = buildHistory(linesPerTurn);

// Free: measure how big the history is before paying for anything.
const { input_tokens } = await client.messages.countTokens({ model: MODEL, messages: history as Anthropic.MessageParam[] });
console.log(`Historial: ${history.length} mensajes, ${input_tokens} tokens de entrada`);
if (process.argv.includes("--count")) process.exit(0);

const trigger = { type: "input_tokens" as const, value: 50_000 };

// A) Default summarization prompt.
await run("A) Compactación por defecto", { type: "compact_20260112", trigger }, history);

// B) Focused summary: custom instructions REPLACE the default prompt.
await run(
  "B) Compactación con instructions",
  {
    type: "compact_20260112",
    trigger,
    instructions:
      "Resume la conversación para continuarla. Conserva LITERALMENTE cada decisión con su código (D-xx) " +
      "y su valor exacto (números, nombres, regiones). Los logs son ruido: descríbelos en una línea.",
  },
  history,
);
