// Nightly drift check: the judge grades a sample of live traffic, with no expected answers.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  PRODUCTION_PROMPT, VerdictSchema, extractionRequestFor, extractionSchema, judgeRequestFor, type ExtractionV2,
  type Verdict,
} from "../mvp/config.ts";
import { load, save, runAll, savedVerdicts, type Saved } from "../mvp/lib.ts";

const PROD_MODEL = "claude-haiku-5-5"; // The model chosen in lesson 3.
const TRAFFIC = "src/intro-evals/prod/traffic";
const OUT = "out/intro-evals/prod";
const HISTORY = `${OUT}/drift-history.json`;
const CANDIDATES = `${OUT}/candidates.json`;
const BUDGET_USD = { serve: 0.05, nightly: 0.3 };
const BASELINE_NIGHTS = 14; // Rolling baseline: the most recent nights.
const MIN_NIGHTS = 5; // With fewer nights, a standard deviation means little.

interface Traffic {
  id: string;
  report: string;
}

interface Night {
  night: string;
  sampled: number;
  judged: number;
  correct: number;
  score: number;
  status: string;
}

type Answer = Omit<ExtractionV2, "risk_source"> & { risk_source?: string | null };

const trafficOf = (night: string): Traffic[] => {
  const file = `${TRAFFIC}/${night}.json`;
  assert.ok(existsSync(file), `no traffic for ${night}`);
  return JSON.parse(readFileSync(file, "utf8"));
};
const answersFile = (night: string) => `${OUT}/traffic/${night}-answers.json`;
const verdictsFile = (night: string) => `${OUT}/nightly/${night}-verdicts.json`;

// Same item, same decision on every run: a hash, not Math.random().
const sampled = (night: string, id: string, rate: number) =>
  parseInt(createHash("sha256").update(`${night}/${id}`).digest("hex").slice(0, 8), 16) / 0x1_0000_0000 < rate;

// Alert only when tonight is clearly below recent nights.
export function driftCheck(history: number[], score: number, n: number) {
  if (history.length < MIN_NIGHTS) return { alert: false, reason: `historial insuficiente (${history.length}/${MIN_NIGHTS} noches)` };
  const recent = history.slice(-BASELINE_NIGHTS);
  const mean = recent.reduce((s, x) => s + x, 0) / recent.length;
  const sd = Math.sqrt(recent.reduce((s, x) => s + (x - mean) ** 2, 0) / (recent.length - 1));
  // A night of n answers is noisy by itself (binomial): never use a spread smaller than that noise.
  // Laplace smoothing keeps that noise above zero when every recent night scored 100%.
  const p = (mean * n + 1) / (n + 2);
  const noise = Math.sqrt((p * (1 - p)) / n);
  const limit = mean - 2 * Math.max(sd, noise);
  return {
    alert: score < limit,
    reason: `línea base ${(mean * 100).toFixed(1)}% (σ ${(sd * 100).toFixed(1)}, ruido de la muestra ${(noise * 100).toFixed(1)}), límite ${(limit * 100).toFixed(1)}%`,
  };
}

// Simulates production: the shipped prompt and model answer the night's reports.
async function serve(night: string) {
  const jobs = trafficOf(night).map((t) => ({
    key: `${night}/${t.id}`, request: extractionRequestFor(PROD_MODEL, t.report, PRODUCTION_PROMPT),
  }));
  await runAll(answersFile(night), extractionSchema(PRODUCTION_PROMPT), jobs, BUDGET_USD.serve);
}

async function nightly(night: string, rate: number, send: boolean) {
  const traffic = new Map(trafficOf(night).map((t) => [`${night}/${t.id}`, t]));
  const answers = load<Saved<Answer>>(answersFile(night));
  assert.equal(answers.length, traffic.size, `Simulate the night's traffic first: serve --night=${night}`);
  const sample = answers.filter((a) => sampled(night, a.key.split("/")[1], rate));
  // Invalid answers fail without a judge: there is nothing to grade.
  const valid = sample.filter((a) => a.output);
  const jobs = valid.map((a) => ({ key: a.key, request: judgeRequestFor(traffic.get(a.key)!.report, a.output!.top_risk) }));
  console.log(`${night}: ${answers.length} respuestas, muestra ${sample.length} (tasa ${rate}), ${jobs.length} para el juez`);
  if (!send) return console.log(`No se ejecutó. Agrega --run para calificar la muestra.`);
  await runAll(verdictsFile(night), VerdictSchema, jobs, BUDGET_USD.nightly, savedVerdicts());

  const verdicts = new Map(load<Saved<Verdict>>(verdictsFile(night)).map((v) => [v.key, v]));
  const verdictOf = (key: string) => verdicts.get(key)?.output?.verdict;
  // "unknown" and missing verdicts are not counted in the score; a person reviews them.
  const judged = sample.filter((a) => !a.output || verdictOf(a.key) === "correct" || verdictOf(a.key) === "incorrect");
  const correct = judged.filter((a) => a.output && verdictOf(a.key) === "correct").length;
  const score = judged.length ? correct / judged.length : 0;

  const history = load<Night>(HISTORY).filter((h) => h.night !== night);
  const check = driftCheck(history.filter((h) => h.night < night).map((h) => h.score), score, judged.length);
  history.push({ night, sampled: sample.length, judged: judged.length, correct, score, status: check.alert ? "alert" : "ok" });
  history.sort((a, b) => a.night.localeCompare(b.night));
  save(HISTORY, history);
  console.log(`Puntuación: ${correct}/${judged.length} (${(score * 100).toFixed(0)}%) | ${check.alert ? "🚨 ALERTA" : "sin alerta"}: ${check.reason}`);
  const review = sample.filter((a) => a.output && verdictOf(a.key) !== "correct" && verdictOf(a.key) !== "incorrect");
  if (review.length) console.log(`Para revisión humana (unknown o sin veredicto): ${review.map((a) => a.key).join(", ")}`);

  // Each failure becomes a candidate case: a person writes its expected answer, then it joins the suite.
  const failures = sample.filter((a) => !a.output || verdictOf(a.key) === "incorrect");
  const candidates = load<Record<string, unknown>>(CANDIDATES).filter((c) => !failures.some((f) => f.key === c.key));
  for (const f of failures) {
    candidates.push({
      key: f.key, report: traffic.get(f.key)!.report, answer: f.output,
      judge: verdicts.get(f.key)?.output?.explanation ?? "respuesta inválida",
      expected: { project_id: "", schedule_status: "", top_risk: "" }, // To be written by a person.
    });
    console.log(`- ${f.key}: ${JSON.stringify(f.output?.top_risk ?? null)}\n  juez: ${verdicts.get(f.key)?.output?.explanation ?? "respuesta inválida"}`);
  }
  save(CANDIDATES, candidates);
  if (failures.length) console.log(`${failures.length} candidatos a casos nuevos en ${CANDIDATES}`);
}

// Free: compares production answers and judge verdicts with labels the nightly job never sees.
function labels() {
  const all: Array<{ id: string; night: string; format: string; project_id: string; schedule_status: string; top_risk: string | null }> =
    JSON.parse(readFileSync(`${TRAFFIC}/labels.json`, "utf8"));
  const table: Record<string, object> = {};
  const notes: string[] = [];
  for (const night of [...new Set(all.map((l) => l.night))]) {
    const answers = new Map(load<Saved<Answer>>(answersFile(night)).map((a) => [a.key.split("/")[1], a.output]));
    const verdicts = new Map(load<Saved<Verdict>>(verdictsFile(night)).map((v) => [v.key.split("/")[1], v.output?.verdict]));
    if (!answers.size) continue;
    for (const format of [...new Set(all.filter((l) => l.night === night).map((l) => l.format))]) {
      const own = all.filter((l) => l.night === night && l.format === format);
      let id = 0, status = 0, nullRisk = 0, nullCases = 0, judgeOk = 0, judgeCorrect = 0;
      for (const l of own) {
        const a = answers.get(l.id);
        if (a?.project_id === l.project_id) id++;
        else notes.push(`${l.id}: ID ${a?.project_id} (esperado ${l.project_id})`);
        if (a?.schedule_status === l.schedule_status) status++;
        else notes.push(`${l.id}: estado ${a?.schedule_status} (esperado ${l.schedule_status})`);
        if (verdicts.get(l.id) === "correct") judgeCorrect++;
        if (l.top_risk === null) {
          nullCases++;
          const codeOk = a?.top_risk === null;
          if (codeOk) nullRisk++;
          if ((verdicts.get(l.id) === "correct") === codeOk) judgeOk++;
        }
      }
      table[`${night} · ${format}`] = {
        informes: own.length, "ID correcto": `${id}/${own.length}`, "estado correcto": `${status}/${own.length}`,
        "juez: correct": `${judgeCorrect}/${own.length}`,
        "null correcto (código)": nullCases ? `${nullRisk}/${nullCases}` : "—",
        "juez = código en null": nullCases ? `${judgeOk}/${nullCases}` : "—",
      };
    }
  }
  console.table(table);
  if (notes.length) console.log(`Errores que el juez no ve (su rúbrica solo cubre top_risk):\n- ${notes.join("\n- ")}`);
}

// Free: the alert rule on illustrative numbers (not measured).
function alertDemo() {
  const history = [0.94, 0.92, 0.96, 0.9, 0.94, 0.92, 0.94];
  for (const [score, n] of [[0.88, 50], [0.8, 50], [0.8, 10]] as const) {
    const c = driftCheck(history, score, n);
    console.log(`Noche con ${score * 100}% en ${n} respuestas → ${c.alert ? "ALERTA" : "sin alerta"} (${c.reason})`);
  }
  // With σ = 0 (every night at 100%), a rule without the noise floor would alert on a single failure.
  const perfect = driftCheck([1, 1, 1, 1, 1], 0.9, 10);
  console.log(`Historial al 100% (σ = 0), noche con 9/10 → ${perfect.alert ? "ALERTA" : "sin alerta"} (${perfect.reason})`);
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    night: { type: "string", default: "night-01" },
    // Real traffic: 1–5%. Our simulated nights are tiny, so the default grades all of it.
    rate: { type: "string", default: "1" },
    run: { type: "boolean", default: false },
  },
});
const command = positionals[0] ?? "alert-demo";
const rate = Number(values.rate);
assert.ok(rate > 0 && rate <= 1, "--rate must be in (0, 1]");
if (command === "serve") {
  if (values.run) await serve(values.night);
  else console.log(`"serve" cuesta dinero y no se ejecutó. Agrega --run para ejecutarlo.`);
} else if (command === "nightly") await nightly(values.night, rate, values.run);
else if (command === "labels") labels();
else if (command === "alert-demo") alertDemo();
else throw new Error(`unknown command: ${command}`);
