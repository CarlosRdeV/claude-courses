import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { CASES, ReportSchema, type CaseType, type EvalCase, type Extraction } from "./cases.ts";
import { grade } from "./grader.ts";

// Set BEFORE looking at cost: 5 tolerable manual reviews out of 50 reports.
const ACCURACY_THRESHOLD = 0.9;
// Soft cap: checked before each call, so in-flight calls can slightly exceed it.
const BUDGET_USD = 0.6;
// Output size is unknown before running; used only for the estimate.
const ASSUMED_OUTPUT_TOKENS = 300;

// USD per 1M tokens, standard rates (checked 2026-11-28). Never mix with batch rates.
const MODELS: Record<string, { input: number; output: number }> = {
  "claude-haiku-4-5": { input: 1, output: 5 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
};

const SYSTEM = `Extrae tres campos de un informe de proyecto.

- project_id: el ID del proyecto, tal como aparece.
- schedule_status: "retrasado" si hoy tiene 1 día o más de retraso; "en_riesgo" si tiene 0 días de retraso pero la fecha de entrega está amenazada; "en_tiempo" en los demás casos.
- main_risk: la oración del riesgo principal, copiada del informe sin la etiqueta. Usa null si el informe no indica ningún riesgo.

Si el informe abarca varios proyectos, extrae solo los datos del proyecto que hoy tiene más días de retraso.`;

interface Row {
  model: string;
  caseId: string;
  type: CaseType;
  actual: Extraction | null;
  grade: ReturnType<typeof grade>;
  stopReason: Anthropic.StopReason | null;
  usage: Anthropic.Usage;
  cost: number;
  ms: number;
}

const client = new Anthropic();
const format = zodOutputFormat(ReportSchema);

// Same request for every model: only `model` changes. Thinking/effort stay at each model's default.
// No refusal fallbacks: another model answering would contaminate the comparison.
const request = (model: string, c: EvalCase) => ({
  model,
  system: SYSTEM,
  messages: [{ role: "user" as const, content: `<informe>\n${c.report}\n</informe>` }],
  output_config: { format },
});

function parse(message: Anthropic.Message): Extraction | null {
  if (message.stop_reason !== "end_turn") return null;
  const text = message.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  try {
    return ReportSchema.parse(JSON.parse(text));
  } catch {
    return null; // Billed but not completed.
  }
}

// Free checks: the grader must accept good answers and reject bad ones.
function checkEval() {
  assert.equal(new Set(CASES.map((c) => c.id)).size, CASES.length, "duplicate case id");
  for (const c of CASES) {
    assert.ok(grade(c.expected, c.expected).pass, `${c.id}: reference answer fails`);
    assert.ok(c.report.includes(c.expected.project_id), `${c.id}: ID not in report`);
    if (c.expected.main_risk) assert.ok(c.report.includes(c.expected.main_risk), `${c.id}: risk not in report`);
    assert.ok(!grade({ ...c.expected, project_id: "XXX-0000" }, c.expected).pass);
    const flipped = c.expected.main_risk === null ? "Riesgo inventado" : null;
    assert.ok(!grade({ ...c.expected, main_risk: flipped }, c.expected).pass);
    assert.ok(!grade(null, c.expected).pass);
    // A risk from any other case must never pass.
    for (const other of CASES) {
      if (other.id !== c.id && other.expected.main_risk && c.expected.main_risk) {
        assert.ok(!grade({ ...c.expected, main_risk: other.expected.main_risk }, c.expected).pass);
      }
    }
  }
  const t09 = CASES.find((c) => c.id === "t09")!.expected;
  assert.ok(grade({ ...t09, main_risk: "La huelga del transporte podría dejar la obra sin cemento." }, t09).pass);
  console.log(`Calificador OK (${CASES.length} casos, sin llamadas a modelos)`);
}

async function estimate(models: string[], cases: EvalCase[]) {
  let total = 0;
  const table: Record<string, object> = {};
  for (const model of models) {
    const counts = await Promise.all(cases.map((c) => client.messages.countTokens(request(model, c))));
    const input = counts.reduce((sum, r) => sum + r.input_tokens, 0);
    const price = MODELS[model];
    const cost = (input * price.input + cases.length * ASSUMED_OUTPUT_TOKENS * price.output) / 1e6;
    total += cost;
    table[model] = { "entrada/caso": Math.round(input / cases.length), "costo estimado": `$${cost.toFixed(4)}` };
  }
  console.table(table);
  console.log(`Estimado total: $${total.toFixed(3)} (supone ${ASSUMED_OUTPUT_TOKENS} tokens de salida por caso)`);
}

let spent = 0;

async function runModel(model: string, cases: EvalCase[]): Promise<Row[]> {
  const rows: Row[] = [];
  // Sequential within a model so each call's latency is not affected by our own concurrency.
  for (const c of cases) {
    if (spent >= BUDGET_USD) throw new Error(`Budget of $${BUDGET_USD} reached: comparison is incomplete`);
    const start = performance.now();
    // API errors abort the run: an outage is not a wrong answer.
    const message = await client.messages.create({ ...request(model, c), max_tokens: 16000 });
    const ms = performance.now() - start;
    const { usage } = message;
    const price = MODELS[model];
    // No caching here, so input_tokens + output_tokens is the whole bill (output includes thinking).
    const cost = (usage.input_tokens * price.input + usage.output_tokens * price.output) / 1e6;
    spent += cost;
    const actual = parse(message);
    rows.push({
      model, caseId: c.id, type: c.type, actual, grade: grade(actual, c.expected),
      stopReason: message.stop_reason, usage, cost, ms,
    });
  }
  return rows;
}

function report(models: string[], rows: Row[]) {
  const pct = (list: Row[]) =>
    list.length ? `${Math.round((100 * list.filter((r) => r.grade.pass).length) / list.length)}%` : "—";
  const accuracy: Record<string, object> = {};
  const costs: Record<string, object> = {};
  const candidates: { model: string; perTask: number }[] = [];

  for (const model of models) {
    const own = rows.filter((r) => r.model === model);
    const done = own.filter((r) => r.grade.pass).length;
    const cost = own.reduce((sum, r) => sum + r.cost, 0);
    const avg = (f: (r: Row) => number) => own.reduce((sum, r) => sum + f(r), 0) / own.length;
    const perTask = done ? cost / done : Infinity;
    const clears = done / own.length >= ACCURACY_THRESHOLD;
    if (clears) candidates.push({ model, perTask });

    accuracy[model] = {
      típico: pct(own.filter((r) => r.type === "tipico")),
      multiproyecto: pct(own.filter((r) => r.type === "multiproyecto")),
      "sin riesgo": pct(own.filter((r) => r.type === "sin_riesgo")),
      general: pct(own),
      "supera umbral": clears ? "sí" : "no",
    };
    costs[model] = {
      completadas: `${done}/${own.length}`,
      "entrada/caso": Math.round(avg((r) => r.usage.input_tokens)),
      "salida/caso": Math.round(avg((r) => r.usage.output_tokens)),
      "pensamiento/caso": Math.round(avg((r) => r.usage.output_tokens_details?.thinking_tokens ?? 0)),
      "costo ejecución": `$${cost.toFixed(5)}`,
      "costo/completada": done ? `$${perTask.toFixed(6)}` : "—",
      "s/caso": (avg((r) => r.ms) / 1000).toFixed(1),
    };
  }

  console.log(`\nPrecisión (umbral ${ACCURACY_THRESHOLD * 100}%)`);
  console.table(accuracy);
  console.log("Costo a tarifas estándar");
  console.table(costs);

  const failures = rows.filter((r) => !r.grade.pass);
  console.log(`Fallos: ${failures.length}`);
  for (const f of failures) {
    const expected = CASES.find((c) => c.id === f.caseId)!.expected;
    console.log(`- ${f.model} ${f.caseId} [${f.stopReason}]\n  esperado: ${JSON.stringify(expected)}\n  obtenido: ${JSON.stringify(f.actual)}`);
  }

  candidates.sort((a, b) => a.perTask - b.perTask);
  console.log(candidates.length ? `\nElegido: ${candidates[0].model}` : "\nNingún modelo supera el umbral");
  console.log(`Gasto total: $${spent.toFixed(4)}`);
}

// Usage: --check (free grader test) | --estimate (free) | --pilot (2 cases) | no flag (full run)
const flag = process.argv[2];
assert.ok([undefined, "--check", "--estimate", "--pilot"].includes(flag), `unknown flag: ${flag}`);
checkEval();

if (flag !== "--check") {
  const models = Object.keys(MODELS);
  const cases = flag === "--pilot" ? CASES.filter((c) => ["t01", "r01"].includes(c.id)) : CASES;
  await estimate(models, cases);

  if (flag !== "--estimate") {
    // Wait for every model, so a failure never discards results that were already paid for.
    const settled = await Promise.allSettled(models.map((m) => runModel(m, cases)));
    const rows = settled.flatMap((s) => (s.status === "fulfilled" ? s.value : []));
    const file = `out/intro-evals/${flag === "--pilot" ? "pilot" : "choose-model"}.json`;
    await mkdir("out/intro-evals", { recursive: true });
    await writeFile(file, JSON.stringify({ system: SYSTEM, rows }, null, 2));

    const errors = settled.flatMap((s, i) => (s.status === "rejected" ? [`${models[i]}: ${s.reason}`] : []));
    if (errors.length) {
      console.error(`Ejecución incompleta, no se elige modelo:\n${errors.join("\n")}\nGasto registrado: $${spent.toFixed(4)}`);
      process.exitCode = 1;
    } else {
      report(models, rows);
      console.log(`Detalle: ${file}`);
    }
  }
}
