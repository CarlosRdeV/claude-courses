import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import {
  CONTROLS, GOLDEN, JUDGE_MODEL, JUDGE_VERSION, MODELS, PRICES, PROMPT_VERSIONS, REPORTS, VerdictSchema,
  extractionRequest, extractionSchema, judgeRequest, type ExtractionV2, type GoldenCase, type PromptVersion,
  type Verdict,
} from "./config.ts";
import { parseAfterSource } from "./courseParser.ts";

// Soft caps per command run: checked before each call, so the last call may exceed them.
const BUDGET_USD = { extract: 0.5, pilot: 0.6, judge: 1 };

const ROOT = "out/intro-evals/mvp";
const answersFile = (prompt: PromptVersion) => `${ROOT}/${prompt}/answers.json`;
const verdictsFile = (prompt: PromptVersion) => `${ROOT}/${prompt}/verdicts-${JUDGE_VERSION}.json`;
// Hand-grading belongs to lesson 2 (prompt v1, first run).
const SHEET = `${ROOT}/v1/hand-grades-${JUDGE_VERSION}.json`;

type Request = ReturnType<typeof extractionRequest> | ReturnType<typeof judgeRequest>;
// v1 answers have no risk_source.
type Answer = Omit<ExtractionV2, "risk_source"> & { risk_source?: string | null };

interface Saved<T> {
  key: string;
  hash: string;
  output: T | null; // null: truncated, refused, or invalid response (billed)
  stopReason: Anthropic.StopReason | null;
  usage: Anthropic.Usage;
  cost: number;
  reusedFrom?: string; // Verdict copied from an identical judge request: not billed again.
}

interface HandGrade {
  key: string;
  report: string;
  expected: string | null;
  answer: string | null;
  human_verdict: "" | Verdict["verdict"];
}

interface Run {
  prompt: PromptVersion;
  rep: number;
}

interface Item {
  key: string;
  caseId: string;
  answer: string | null;
}

const client = new Anthropic();
const golden = new Map(GOLDEN.map((c) => [c.id, c]));
const DEV = GOLDEN.filter((c) => c.split === "dev");
// Run 1 keeps lesson 2's key format, so existing results stay valid.
const answerKey = (model: string, caseId: string, rep: number) =>
  rep === 1 ? `${model}/${caseId}` : `${model}/${caseId}#${rep}`;
const modelOf = (key: string) => key.split("/")[0];
const caseIdOf = (key: string) => key.split("/")[1].split("#")[0];

function load<T>(file: string): T[] {
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T[]) : [];
}

function save(file: string, data: unknown) {
  mkdirSync(dirname(file), { recursive: true });
  // Write then rename, so a crash never leaves a half-written results file.
  writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2));
  renameSync(`${file}.tmp`, file);
}

const requestHash = (request: Request) => createHash("sha256").update(JSON.stringify(request)).digest("hex");

function costOf(model: string, usage: { input_tokens: number; output_tokens: number }) {
  const price = PRICES[model];
  return (usage.input_tokens * price.input + usage.output_tokens * price.output) / 1e6;
}

// Successful verdicts from every prompt version, by request hash.
function savedVerdicts() {
  const byHash = new Map<string, Saved<Verdict>>();
  for (const prompt of PROMPT_VERSIONS) {
    for (const row of load<Saved<Verdict>>(verdictsFile(prompt))) {
      if (row.output && !row.reusedFrom) byHash.set(row.hash, row);
    }
  }
  return byHash;
}

// Saves after each call and skips finished work, so a rerun never pays twice.
async function runAll<S extends z.ZodType>(
  file: string, schema: S, jobs: { key: string; request: Request }[], budget: number,
  reuse = new Map<string, Saved<z.infer<S>>>(),
) {
  const rows = load<Saved<z.infer<S>>>(file);
  const done = new Map(rows.map((r) => [r.key, r]));
  const hashed = jobs.map((job) => ({ ...job, hash: requestHash(job.request) }));
  // Check every saved row before paying for anything.
  for (const { key, hash } of hashed) {
    const previous = done.get(key);
    if (previous && previous.hash !== hash) {
      throw new Error(`${key}: the request changed since it was saved. Add a new prompt or judge version.`);
    }
  }
  let spent = 0;
  let calls = 0;
  let reused = 0;
  for (const { key, request, hash } of hashed) {
    if (done.has(key)) continue;
    const copy = reuse.get(hash);
    if (copy) {
      rows.push({ ...copy, key, cost: 0, reusedFrom: copy.key });
      done.set(key, rows.at(-1)!);
      reused++;
      save(file, rows);
      continue;
    }
    if (spent >= budget) throw new Error(`Budget of $${budget} reached. Results so far are saved in ${file}`);
    // No refusal fallbacks: another model answering would contaminate the results.
    const message = await client.messages.create({ ...request, max_tokens: 16000 });
    let output: z.infer<S> | null = null;
    if (message.stop_reason === "end_turn") {
      const text = message.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("");
      try {
        output = schema.parse(JSON.parse(text));
      } catch {
        // Invalid output stays null.
      }
    }
    const cost = costOf(request.model, message.usage);
    spent += cost;
    calls++;
    const row = { key, hash, output, stopReason: message.stop_reason, usage: message.usage, cost };
    rows.push(row);
    done.set(key, row);
    // Identical requests later in this same run reuse this verdict.
    if (output) reuse.set(hash, row);
    save(file, rows);
  }
  console.log(`Llamadas: ${calls} | Reutilizados: ${reused} | Gasto: $${spent.toFixed(4)} | Guardado en ${file}`);
}

const extractionJobs = ({ prompt, rep }: Run, cases: GoldenCase[] = GOLDEN) =>
  MODELS.flatMap((model) =>
    cases.map((c) => ({ key: answerKey(model, c.id, rep), request: extractionRequest(model, c.id, prompt) })),
  );

function savedAnswers(prompt: PromptVersion) {
  return new Map(load<Saved<Answer>>(answersFile(prompt)).map((r) => [r.key, r]));
}

// Every answer of a run, checked against the current request. Throws if the run is incomplete.
function loadRun(run: Run, cases: GoldenCase[] = GOLDEN) {
  const rows = savedAnswers(run.prompt);
  return extractionJobs(run, cases).map(({ key, request }) => {
    const row = rows.get(key);
    assert.ok(row, `Falta ${run.prompt} #${run.rep} ${key}: ejecuta primero la extracción`);
    assert.equal(row.hash, requestHash(request), `${key}: the saved answer belongs to another configuration`);
    return { key, model: modelOf(key), c: golden.get(caseIdOf(key))!, row };
  });
}

// Runs whose answers are complete for every model and case, starting at 1.
function completeReps(prompt: PromptVersion) {
  const reps: number[] = [];
  const rows = savedAnswers(prompt);
  for (let rep = 1; extractionJobs({ prompt, rep }).every((j) => rows.has(j.key)); rep++) reps.push(rep);
  return reps;
}

// Only what code cannot decide goes to the judge.
const needsJudge = (c: GoldenCase, answer: Answer | null) => c.top_risk !== null && !!answer && answer.top_risk !== null;

function freeTextItems(run: Run): Item[] {
  return loadRun(run).flatMap(({ key, c, row }) =>
    needsJudge(c, row.output) ? [{ key, caseId: c.id, answer: row.output!.top_risk }] : [],
  );
}

// Lesson 2 pilot: prompt v1, first run, dev cases code can also grade, plus the controls.
const pilotItems = (): Item[] =>
  loadRun({ prompt: "v1", rep: 1 }, DEV.filter((c) => c.category === "missing_risk")).flatMap(({ key, c, row }) =>
    row.output ? [{ key, caseId: c.id, answer: row.output.top_risk }] : [],
  );
const controlItems = (): Item[] =>
  CONTROLS.map((k) => ({ key: `control/${k.id}`, caseId: k.case_id, answer: k.answer }));

const toJobs = (items: Item[]) => items.map((i) => ({ key: i.key, request: judgeRequest(i.caseId, i.answer) }));

function loadVerdicts(prompt: PromptVersion, items: Item[]) {
  const rows = new Map(load<Saved<Verdict>>(verdictsFile(prompt)).map((r) => [r.key, r]));
  return new Map(items.flatMap((item) => {
    const row = rows.get(item.key);
    if (!row) return [];
    assert.equal(row.hash, requestHash(judgeRequest(item.caseId, item.answer)), `${item.key}: stale verdict`);
    return [[item.key, row] as const];
  }));
}

type RiskGrade = Verdict["verdict"] | "needs_judge";

// Code decides every null case. Everything else goes to the judge.
function gradeRiskWithCode(expected: string | null, actual: string | null): RiskGrade {
  if (expected === null || actual === null) return expected === actual ? "correct" : "incorrect";
  return "needs_judge";
}

const normalize = (s: string) => s.replace(/\s+/g, " ").trim().replace(/[.;:,"'«»]+$/, "");

// Is the quote really in the report? Checked by code, free.
function quoteIsLiteral(caseId: string, quote: string | null | undefined) {
  return quote === null || quote === undefined || normalize(REPORTS.get(caseId)!).includes(normalize(quote));
}

function gradeRun(run: Run) {
  const verdicts = loadVerdicts(run.prompt, freeTextItems(run));
  return loadRun(run).map(({ key, model, c, row }) => {
    const output = row.output;
    const id = output?.project_id === c.project_id;
    const status = output?.schedule_status === c.schedule_status;
    const code = output ? gradeRiskWithCode(c.top_risk, output.top_risk) : "incorrect";
    const judged = verdicts.get(key)?.output;
    // A missing or "unknown" verdict stays pending: it needs a person, not a guess.
    const risk = code === "needs_judge" ? (judged?.verdict ?? "unknown") : code;
    const result = !id || !status || risk === "incorrect" ? "fail" : risk === "unknown" ? "pending" : "pass";
    return {
      key, model, c, row, id, status, risk, result,
      // Unsupported: a risk where the report has none, or one the judge rejected.
      unsupported: c.top_risk === null ? !!output && output.top_risk !== null : risk === "incorrect" && output?.top_risk !== null,
      literal: quoteIsLiteral(c.id, output?.risk_source),
      why: code === "needs_judge" ? (judged?.explanation ?? "sin veredicto del juez") : "calificado con código",
    };
  });
}

function check() {
  assert.equal(golden.size, GOLDEN.length, "duplicate case id");
  assert.equal(new Set(CONTROLS.map((c) => c.id)).size, CONTROLS.length, "duplicate control id");
  assert.ok(!MODELS.includes(JUDGE_MODEL), "the judge must not grade its own answers");
  for (const model of [...MODELS, JUDGE_MODEL]) assert.ok(PRICES[model], `${model}: missing price`);
  for (const c of GOLDEN) {
    assert.ok(REPORTS.get(c.id)?.includes(c.project_id), `${c.id}: ID not in report`);
    assert.equal(c.top_risk === null, c.category === "missing_risk", `${c.id}: category does not match top_risk`);
    if (c.top_risk) {
      const prompt = JSON.stringify(judgeRequest(c.id, "X"));
      assert.ok(!prompt.includes(c.top_risk), `${c.id}: the judge can see the expected answer`);
    }
  }
  for (const k of CONTROLS) {
    const c = golden.get(k.case_id);
    assert.ok(c && c.split === "dev", `${k.id}: unknown or holdout case`);
    const code = gradeRiskWithCode(c.top_risk, k.answer);
    if (code !== "needs_judge") assert.equal(code, k.expected_verdict, `${k.id}: wrong control label`);
  }
  assert.equal(gradeRiskWithCode(null, null), "correct");
  assert.equal(gradeRiskWithCode(null, "x"), "incorrect");
  assert.equal(gradeRiskWithCode("x", null), "incorrect");
  assert.equal(gradeRiskWithCode("x", "x"), "needs_judge");
  assert.ok(quoteIsLiteral("r001", "si tarda más, no se podrá excavar."));
  assert.ok(!quoteIsLiteral("r001", "La tubería de gas podría retrasar la excavación."));
  // The course's parser: quote first, then JSON (also inside a code block).
  const json = '{"project_id":"MER-1","schedule_status":"delayed","top_risk":null}';
  assert.deepEqual(parseAfterSource(`<source>none</source>\n${json}`), JSON.parse(json));
  assert.deepEqual(parseAfterSource(`<source>none</source>\n\`\`\`json\n${json}\n\`\`\``), JSON.parse(json));
  assert.throws(() => parseAfterSource("<source>none</source> sin JSON"));
  const count = (cases: GoldenCase[], category: string) => cases.filter((c) => c.category === category).length;
  const describe = (cases: GoldenCase[]) =>
    `${cases.length} (${count(cases, "typical")} typical, ${count(cases, "multi_project")} multi_project, ${count(cases, "missing_risk")} missing_risk)`;
  console.log(
    `OK: dev ${describe(DEV)}, holdout ${describe(GOLDEN.filter((c) => c.split === "holdout"))}, ${CONTROLS.length} controles`,
  );
}

// Free: counts real input tokens. Output tokens are unknown until we run, so they are a range.
async function estimate(runs: Run[]) {
  const countInput = async (requests: Request[]) =>
    (await Promise.all(requests.map((r) => client.messages.countTokens(r)))).reduce((s, r) => s + r.input_tokens, 0);
  const table: Record<string, object> = {};
  let low = 0;
  let high = 0;
  const add = (name: string, model: string, calls: number, input: number, outputLow: number, outputHigh: number) => {
    if (!calls) return;
    const lowCost = costOf(model, { input_tokens: input, output_tokens: calls * outputLow });
    const highCost = costOf(model, { input_tokens: input, output_tokens: calls * outputHigh });
    low += lowCost;
    high += highCost;
    table[name] = {
      llamadas: calls,
      "entrada/llamada": Math.round(input / calls),
      "salida supuesta": `${outputLow}-${outputHigh}`,
      "costo USD": `${lowCost.toFixed(3)}-${highCost.toFixed(3)}`,
    };
  };
  // Measured in lesson 2 (prompt v1): average output per extraction and per verdict.
  const v1 = load<Saved<Answer>>(answersFile("v1"));
  const avgOut = (model: string) => {
    const own = v1.filter((r) => modelOf(r.key) === model);
    return own.length ? Math.round(own.reduce((s, r) => s + r.usage.output_tokens, 0) / own.length) : 100;
  };
  const judged = savedVerdicts();
  let judgeCalls = 0;
  let judgeInput = 0;
  for (const run of runs) {
    const answers = savedAnswers(run.prompt);
    for (const model of MODELS) {
      const missing = extractionJobs(run).filter((j) => modelOf(j.key) === model && !answers.has(j.key));
      // A quote adds output tokens: the high end assumes 300.
      const extra = run.prompt === "v1" ? 0 : 40;
      add(`extract ${run.prompt} #${run.rep} ${model}`, model, missing.length,
        await countInput(missing.map((j) => j.request)), avgOut(model) + extra, 300);
    }
    // Upper bound: every case with an expected risk may need the judge, unless an identical verdict exists.
    const judgeRequests = extractionJobs(run).flatMap(({ key }) => {
      const c = golden.get(caseIdOf(key))!;
      const saved = answers.get(key);
      if (saved) return needsJudge(c, saved.output) ? [judgeRequest(c.id, saved.output!.top_risk)] : [];
      // Not extracted yet: the expected risk stands in for the answer, only to count tokens.
      return c.top_risk ? [judgeRequest(c.id, c.top_risk)] : [];
    }).filter((r) => !judged.has(requestHash(r)));
    judgeCalls += judgeRequests.length;
    judgeInput += await countInput(judgeRequests);
  }
  add("judge (máximo, sin reutilizar)", JUDGE_MODEL, judgeCalls, judgeInput, 103, 224);
  console.table(table);
  console.log(`Total estimado: $${low.toFixed(2)}-$${high.toFixed(2)} | Topes por comando: ${JSON.stringify(BUDGET_USD)}`);
}

function pilotReport() {
  const pilot = loadVerdicts("v1", pilotItems());
  const controls = loadVerdicts("v1", controlItems());
  const table: Record<string, object> = {};
  for (const model of MODELS) {
    const own = pilotItems().filter((p) => modelOf(p.key) === model);
    const verdictOf = (p: Item) => pilot.get(p.key)?.output?.verdict;
    const agree = own.filter((p) => verdictOf(p) === gradeRiskWithCode(golden.get(p.caseId)!.top_risk, p.answer)).length;
    table[model] = {
      correct: own.filter((p) => verdictOf(p) === "correct").length,
      incorrect: own.filter((p) => verdictOf(p) === "incorrect").length,
      unknown: own.filter((p) => verdictOf(p) === "unknown").length,
      "sin veredicto": own.filter((p) => !verdictOf(p)).length,
      "coincide con código": `${agree}/${own.length}`,
    };
  }
  console.log("\nJuez frente a código (v1, missing_risk de dev)");
  console.table(table);
  const byKey = new Map(CONTROLS.map((k) => [`control/${k.id}`, k]));
  const misses = [...byKey].filter(([key, k]) => controls.get(key)?.output?.verdict !== k.expected_verdict);
  console.log(`Controles: ${CONTROLS.length - misses.length}/${CONTROLS.length} como se esperaba`);
  for (const [key, k] of misses) {
    console.log(`- ${k.id} (${k.why}): esperado ${k.expected_verdict}, obtenido ${JSON.stringify(controls.get(key)?.output ?? null)}`);
  }
}

function report(prompt: PromptVersion) {
  const reps = completeReps(prompt);
  assert.ok(reps.length, `No hay ninguna ejecución completa de ${prompt}`);
  const table: Record<string, object> = {};
  const failures: string[] = [];
  for (const rep of reps) {
    const graded = gradeRun({ prompt, rep });
    for (const model of MODELS) {
      const own = graded.filter((g) => g.model === model);
      const dev = own.filter((g) => g.c.split === "dev");
      const holdout = own.filter((g) => g.c.split === "holdout");
      const passes = (list: typeof own) => list.filter((g) => g.result === "pass").length;
      const rate = (category: string) => {
        const list = dev.filter((g) => g.c.category === category);
        return `${passes(list)}/${list.length}`;
      };
      const cost = dev.reduce((s, g) => s + g.row.cost, 0);
      table[`${model} #${rep}`] = {
        typical: rate("typical"), multi: rate("multi_project"), missing: rate("missing_risk"),
        "dev completadas": `${passes(dev)}/${dev.length}`,
        "holdout completadas": `${passes(holdout)}/${holdout.length}`,
        pendientes: own.filter((g) => g.result === "pending").length,
        "sin respaldo": own.filter((g) => g.unsupported).length,
        "cita no literal": prompt === "v1" ? "—" : own.filter((g) => !g.literal).length,
        "costo dev": `$${cost.toFixed(5)}`,
        "costo/completada dev": passes(dev) ? `$${(cost / passes(dev)).toFixed(6)}` : "—",
      };
      for (const g of own) {
        if (g.result !== "pass" || !g.literal) {
          failures.push(`- #${rep} ${g.key} [${g.c.split}]: ${g.result}${g.literal ? "" : " (cita no literal)"} | ${JSON.stringify(g.row.output)}\n  riesgo: ${g.risk} (${g.why})`);
        }
      }
    }
  }
  console.log(`\nResultados de ${prompt} (tarea completada = los tres campos correctos; costo a tarifas estándar)`);
  console.table(table);
  if (failures.length) console.log(`Fallos, pendientes y citas no literales:\n${failures.join("\n")}`);
}

// Case by case: what v2 fixed, what it broke, and what changes between runs of the same prompt.
function compare() {
  const results = new Map<string, string[]>();
  for (const prompt of PROMPT_VERSIONS) {
    for (const rep of completeReps(prompt)) {
      for (const g of gradeRun({ prompt, rep })) {
        const id = `${g.model}/${g.c.id}`;
        const line = results.get(`${prompt}|${id}`) ?? [];
        line.push(g.result === "pass" ? "✓" : g.result === "pending" ? "?" : "✗");
        results.set(`${prompt}|${id}`, line);
      }
    }
  }
  const [base, next] = PROMPT_VERSIONS;
  const lines: string[] = [];
  let fixed = 0;
  let broken = 0;
  for (const model of MODELS) {
    for (const c of GOLDEN) {
      const id = `${model}/${c.id}`;
      const before = results.get(`${base}|${id}`) ?? [];
      const after = results.get(`${next}|${id}`) ?? [];
      if (!before.length || !after.length) continue;
      if (before.every((r) => r === "✓") && after.some((r) => r !== "✓")) broken++;
      if (before.some((r) => r !== "✓") && after.every((r) => r === "✓")) fixed++;
      const unstable = new Set(before).size > 1 || new Set(after).size > 1;
      if (before.join("") !== after.join("") || unstable) {
        lines.push(`- ${id} [${c.split}/${c.category}]: ${base} ${before.join("")} → ${next} ${after.join("")}${unstable ? "  (cambia entre ejecuciones)" : ""}`);
      }
    }
  }
  console.log(`\n${base} → ${next}: arreglados ${fixed} | rotos (correctos que fallan) ${broken}`);
  console.log(lines.length ? lines.join("\n") : "Ningún caso cambió.");
}

// Same spread across models and cases on every run. Verdicts are left out so grading is blind.
function createSheet() {
  if (existsSync(SHEET)) throw new Error(`${SHEET} already exists; it may contain your grades`);
  const items = freeTextItems({ prompt: "v1", rep: 1 }).filter((i) => golden.get(i.caseId)!.split === "dev");
  const judged = loadVerdicts("v1", items);
  assert.equal(judged.size, items.length, "Falta completar la ejecución del juez");
  // The hash gives a stable pseudo-random order without looking at verdicts.
  const sorted = items
    .map((i) => ({ ...i, order: createHash("sha256").update(i.key).digest("hex") }))
    .sort((a, b) => a.order.localeCompare(b.order));
  const random = MODELS.flatMap((m) => sorted.filter((i) => modelOf(i.key) === m).slice(0, 4));
  // Also include every answer the judge did not accept: those verdicts are the ones to double-check.
  const flagged = sorted.filter((i) => judged.get(i.key)?.output?.verdict !== "correct" && !random.includes(i));
  const sheet: HandGrade[] = [...random, ...flagged]
    .sort((a, b) => a.order.localeCompare(b.order))
    .map((i) => ({
      key: i.key, report: REPORTS.get(i.caseId)!, expected: golden.get(i.caseId)!.top_risk,
      answer: i.answer, human_verdict: "",
    }));
  save(SHEET, sheet);
  console.log(`Completa "human_verdict" (correct | incorrect | unknown) en ${SHEET}, sin mirar los veredictos`);
}

function agreement() {
  const sheet = load<HandGrade>(SHEET);
  assert.ok(sheet.length, "Crea primero la hoja con: npm run evals:mvp -- sheet");
  for (const g of sheet) {
    assert.ok(VerdictSchema.shape.verdict.safeParse(g.human_verdict).success, `${g.key}: falta human_verdict o no es válido`);
  }
  const verdicts = loadVerdicts("v1", sheet.map((g) => ({ key: g.key, caseId: caseIdOf(g.key), answer: g.answer })));
  const misses = sheet.filter((g) => verdicts.get(g.key)?.output?.verdict !== g.human_verdict);
  console.log(`Coincidencia entre tú y el juez: ${sheet.length - misses.length}/${sheet.length}`);
  console.log("La muestra incluye todas las respuestas no aceptadas por el juez: no estima su precisión general.");
  for (const g of misses) {
    console.log(`- ${g.key}: tú ${g.human_verdict}, juez ${JSON.stringify(verdicts.get(g.key)?.output ?? null)}`);
  }
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    prompt: { type: "string", default: "v1" },
    rep: { type: "string", default: "1" },
    reps: { type: "string" },
    run: { type: "boolean", default: false },
    // Lower the command's cap, e.g. to share one budget across several commands.
    budget: { type: "string" },
  },
});
const command = positionals[0] ?? "check";
const prompt = values.prompt as PromptVersion;
assert.ok(PROMPT_VERSIONS.includes(prompt), `unknown prompt: ${prompt}`);
const rep = Number(values.rep);
assert.ok(Number.isInteger(rep) && rep >= 1, `invalid --rep: ${values.rep}`);
const current: Run = { prompt, rep };
const cap = (defaultCap: number) => {
  if (values.budget === undefined) return defaultCap;
  const budget = Number(values.budget);
  assert.ok(budget >= 0 && budget <= defaultCap, `--budget must be between 0 and ${defaultCap}`);
  return budget;
};

// Paid commands do nothing without --run.
const PAID: Record<string, () => Promise<void>> = {
  extract: () => runAll(answersFile(prompt), extractionSchema(prompt), extractionJobs(current), cap(BUDGET_USD.extract)),
  pilot: async () => {
    await runAll(verdictsFile("v1"), VerdictSchema, toJobs([...pilotItems(), ...controlItems()]), cap(BUDGET_USD.pilot), savedVerdicts());
    pilotReport();
  },
  judge: async () => {
    await runAll(verdictsFile(prompt), VerdictSchema, toJobs(freeTextItems(current)), cap(BUDGET_USD.judge), savedVerdicts());
    report(prompt);
  },
};
const FREE: Record<string, () => void | Promise<void>> = {
  check: () => {}, // check() always runs below.
  // --reps=v2:1,v2:2,v1:2 estimates several runs at once; by default, the --prompt/--rep run.
  estimate: () =>
    estimate(
      values.reps
        ? values.reps.split(",").map((s) => {
            const [p, r] = s.split(":");
            assert.ok(PROMPT_VERSIONS.includes(p as PromptVersion) && Number(r) >= 1, `invalid --reps item: ${s}`);
            return { prompt: p as PromptVersion, rep: Number(r) };
          })
        : [current],
    ),
  report: () => {
    if (prompt === "v1") pilotReport();
    report(prompt);
  },
  compare,
  sheet: createSheet,
  agreement,
};

assert.ok(Object.hasOwn(PAID, command) || Object.hasOwn(FREE, command), `unknown command: ${command}`);
if (values.budget !== undefined) {
  assert.ok(Object.hasOwn(BUDGET_USD, command), `--budget only applies to paid commands`);
  cap(BUDGET_USD[command as keyof typeof BUDGET_USD]);
}
check();
if (Object.hasOwn(FREE, command)) await FREE[command]();
else if (values.run) await PAID[command]();
else console.log(`"${command}" cuesta dinero y no se ejecutó. Agrega --run para ejecutarlo.`);
