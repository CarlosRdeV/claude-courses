// Smoke eval for CI: a few cases on the standard API (a merge is waiting for it).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import {
  PRODUCTION_PROMPT, PROMPT_VERSIONS, VerdictSchema, extractionRequest, extractionSchema, judgeRequest,
  type PromptVersion,
} from "../mvp/config.ts";
import { client, costOf, golden, gradeRiskWithCode, parseOutput } from "../mvp/lib.ts";

export const SMOKE_MODEL = "claude-haiku-5-5";
export const SMOKE_THRESHOLD = 0.88; // With 10 cases: 9 must pass.
// Every report type, in roughly the suite's proportions: 6 typical, 2 multi_project, 2 missing_risk.
export const SMOKE_CASES = ["r001", "r002", "r003", "r007", "r010", "r012", "r013", "r015", "r017", "r020"];
const CONCURRENCY = 5;
const MARKER = "<!-- smoke-eval -->";

// Runs fn over items with at most `limit` calls at a time, keeping the order.
async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function gradeCase(prompt: PromptVersion, caseId: string) {
  const c = golden.get(caseId)!;
  // API errors propagate: an outage must not look like a failing prompt.
  const message = await client.messages.create({ ...extractionRequest(SMOKE_MODEL, caseId, prompt), max_tokens: 16000 });
  let cost = costOf(SMOKE_MODEL, message.usage);
  const answer = parseOutput(message, extractionSchema(prompt));
  const id = answer?.project_id === c.project_id;
  const status = answer?.schedule_status === c.schedule_status;
  let risk = answer ? gradeRiskWithCode(c.top_risk, answer.top_risk) : "incorrect";
  let explanation = answer ? "calificado con código" : `respuesta inválida (${message.stop_reason})`;
  if (risk === "needs_judge") {
    const request = judgeRequest(caseId, answer!.top_risk);
    const verdict = await client.messages.create({ ...request, max_tokens: 16000 });
    cost += costOf(request.model, verdict.usage);
    const parsed = parseOutput(verdict, VerdictSchema);
    // "unknown" or no verdict does not pass: a person has to look before merging.
    risk = parsed?.verdict ?? "unknown";
    explanation = parsed?.explanation ?? `sin veredicto (${verdict.stop_reason})`;
  }
  return {
    id: caseId, category: c.category, pass: id && status && risk === "correct",
    fields: { project_id: id, schedule_status: status, top_risk: risk }, answer, explanation, cost,
  };
}

export async function runSmoke(prompt: PromptVersion) {
  const start = performance.now();
  const cases = await pool(SMOKE_CASES, CONCURRENCY, (id) => gradeCase(prompt, id));
  const passed = cases.filter((c) => c.pass).length;
  const score = passed / cases.length;
  // The overall score can hide a regression in one report type, so each type must clear the threshold too.
  const byCategory = [...new Set(cases.map((c) => c.category))].map((category) => {
    const own = cases.filter((c) => c.category === category);
    const ok = own.filter((c) => c.pass).length;
    return { category, passed: ok, total: own.length, ok: ok / own.length >= SMOKE_THRESHOLD };
  });
  return {
    prompt, model: SMOKE_MODEL, threshold: SMOKE_THRESHOLD, passed, total: cases.length, score, byCategory,
    ok: score >= SMOKE_THRESHOLD && byCategory.every((c) => c.ok), costUSD: cases.reduce((s, c) => s + c.cost, 0),
    seconds: (performance.now() - start) / 1000, cases,
  };
}

type SmokeResult = Awaited<ReturnType<typeof runSmoke>>;

const pct = (x: number) => `${Math.round(x * 100)}%`;

// The headline names what failed, so a 90% total next to a ❌ is never a puzzle.
function headline(r: SmokeResult) {
  const threshold = pct(r.threshold);
  if (r.ok) return `✅ Smoke eval aprobado: ${r.passed}/${r.total} (${pct(r.score)})`;
  const reasons = [
    ...(r.score < r.threshold ? [`el total ${r.passed}/${r.total} (${pct(r.score)})`] : []),
    ...r.byCategory.filter((c) => !c.ok).map((c) => `${c.category} ${c.passed}/${c.total} (${pct(c.passed / c.total)})`),
  ];
  return `❌ Smoke eval no aprobado: ${reasons.join(" y ")} por debajo del ${threshold}`;
}

export function summary(r: SmokeResult) {
  const mark = (ok: boolean) => (ok ? "✅" : "❌");
  const lines = [
    MARKER,
    `### ${headline(r)}`,
    `Regla: el total **y cada tipo de informe** deben llegar al ${pct(r.threshold)}.`,
    "",
    `Total: ${mark(r.score >= r.threshold)} ${r.passed}/${r.total} (${pct(r.score)}) · Por tipo: ${r.byCategory
      .map((c) => `${mark(c.ok)} ${c.category} ${c.passed}/${c.total}`).join(" · ")}`,
    "",
    `Prompt \`${r.prompt}\` · ${r.model} · ${r.seconds.toFixed(0)} s · $${r.costUSD.toFixed(4)}`,
    "",
    "| Caso | Tipo | ID | Estado | Riesgo | Resultado |",
    "|---|---|---|---|---|---|",
    ...r.cases.map((c) =>
      `| ${c.id} | ${c.category} | ${c.fields.project_id ? "✓" : "✗"} | ${c.fields.schedule_status ? "✓" : "✗"} | ${c.fields.top_risk} | ${c.pass ? "✅" : "❌"} |`),
  ];
  const failed = r.cases.filter((c) => !c.pass);
  if (failed.length) {
    lines.push("", "**Casos que fallaron:**");
    for (const c of failed) lines.push(`- \`${c.id}\`: ${JSON.stringify(c.answer?.top_risk ?? null)}. ${c.explanation}`);
  }
  return lines.join("\n") + "\n";
}

// CLI: writes the results (JSON) and the PR comment (Markdown). Exit code 1 if below the threshold.
if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({
    options: {
      prompt: { type: "string", default: PRODUCTION_PROMPT },
      out: { type: "string", default: "out/intro-evals/prod/smoke-results.json" },
      summary: { type: "string", default: "out/intro-evals/prod/smoke-summary.md" },
      run: { type: "boolean", default: false },
    },
  });
  const prompt = values.prompt as PromptVersion;
  if (!PROMPT_VERSIONS.includes(prompt)) throw new Error(`unknown prompt: ${prompt}`);
  for (const id of SMOKE_CASES) if (!golden.has(id)) throw new Error(`unknown smoke case: ${id}`);
  // CI passes --run explicitly; locally this keeps the no-spend-by-default rule.
  if (!values.run) {
    console.log(`El smoke eval cuesta dinero y no se ejecutó (prompt ${prompt}). Agrega --run para ejecutarlo.`);
  } else {
    const result = await runSmoke(prompt);
    for (const file of [values.out, values.summary]) mkdirSync(dirname(file), { recursive: true });
    writeFileSync(values.out, JSON.stringify(result, null, 2));
    writeFileSync(values.summary, summary(result));
    console.log(summary(result));
    process.exitCode = result.ok ? 0 : 1;
  }
}
