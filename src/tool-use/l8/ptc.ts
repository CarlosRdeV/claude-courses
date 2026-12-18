// Lesson 8 (part 1): programmatic tool calling vs. the classic tool loop.
// Same question, same two tools; only what reaches Claude's context changes.
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { MONTH, employees, groundTruth, timesheet, trapEmployee } from "./data.js";

type Beta = Anthropic.Beta.Messages.BetaMessageParam;
const CODE_EXECUTION = "code_execution_20260120";
// Per-MTok prices; cache read is 0.05× on Sonnet 5.5 (course said 0.1× on Sonnet 5). Haiku 5.5 cache read assumed 0.1×.
const PRICES = {
  "claude-sonnet-5-5": { in: 2, out: 10, read: 0.1, write: 2.5 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, read: 0.01, write: 0.125 },
} as const;
const OUT = "out/tool-use";
const QUESTION = `¿Qué ingenieros estuvieron por debajo del 70% de utilización en ${MONTH}? Responde en español con la lista (nombre, ID y utilización).`;

const LIST_EMPLOYEES: Anthropic.Beta.BetaTool = {
  name: "list_employees",
  description: "Lists every engineer on Meridian's roster. Returns a JSON array: " +
    '[{"employee_id": str, "name": str, "discipline": str}]',
  input_schema: { type: "object", properties: {} },
};
const GET_EMPLOYEE_HOURS: Anthropic.Beta.BetaTool = {
  name: "get_employee_hours",
  description: "Returns one engineer's timesheet for a month as JSON: " +
    '{"employee_id": str, "name": str, "discipline": str, "month": "YYYY-MM", "available_hours": float, ' +
    '"billable_hours": float, "utilization": float 0-1 (billable/available, 3 decimals), ' +
    '"entries": [{"date": "YYYY-MM-DD", "project": str, "hours": float, "billable": bool}]}',
  input_schema: {
    type: "object",
    properties: { employee_id: { type: "string" }, month: { type: "string", description: "YYYY-MM" } },
    required: ["employee_id", "month"],
  },
};

const MODES = ["ptc", "classic", "seq"] as const;
type Mode = (typeof MODES)[number];
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    mode: { type: "string", default: "ptc" },
    model: { type: "string", default: "claude-sonnet-5-5" },
    cache: { type: "boolean", default: false }, // top-level automatic caching
    budget: { type: "string", default: "1" },
    effort: { type: "string", default: "medium" },
  },
});
const mode = values.mode as Mode;
assert.ok(MODES.includes(mode), `--mode must be one of ${MODES}`);
assert.ok(values.model in PRICES, `--model must be one of ${Object.keys(PRICES)}`);
const PRICE = PRICES[values.model as keyof typeof PRICES];
const BUDGET = Number(values.budget);

function toolsFor(m: Mode): Anthropic.Beta.BetaToolUnion[] {
  if (m !== "ptc") return [LIST_EMPLOYEES, GET_EMPLOYEE_HOURS];
  return [
    { type: CODE_EXECUTION, name: "code_execution" },
    { ...LIST_EMPLOYEES, allowed_callers: [CODE_EXECUTION] },
    { ...GET_EMPLOYEE_HOURS, allowed_callers: [CODE_EXECUTION] },
  ];
}
// seq reproduces the course's 42-request run: one tool call per response.
const toolChoice = (m: Mode) => (m === "seq" ? { tool_choice: { type: "auto" as const, disable_parallel_tool_use: true } } : {});

function runTool(name: string, input: Record<string, unknown>): string {
  if (name === "list_employees") return JSON.stringify(employees());
  if (name === "get_employee_hours") {
    const t = input.month === MONTH ? timesheet(String(input.employee_id)) : undefined;
    return t ? JSON.stringify(t) : JSON.stringify({ error: `no timesheet for ${input.employee_id} ${input.month}` });
  }
  return JSON.stringify({ error: `unknown tool ${name}` });
}

const client = new Anthropic();
const usd = (u: Anthropic.Beta.BetaUsage) =>
  (u.input_tokens * PRICE.in + (u.cache_read_input_tokens ?? 0) * PRICE.read +
    (u.cache_creation_input_tokens ?? 0) * PRICE.write + u.output_tokens * PRICE.out) / 1e6;

function grade(answer: string) {
  const want = groundTruth();
  const found = want.filter((t) => answer.includes(t.employee_id) || answer.includes(t.name));
  const trap = trapEmployee();
  // Trap counts only if it appears on a line that isn't ruling it out.
  const trapLines = answer.split("\n").filter((l) => l.includes(trap.employee_id) || l.includes(trap.name));
  const trapListed = trapLines.some((l) => !/\bno\b|exactamente|justo|igual|límite|excluid/i.test(l));
  return { found: found.length, of: want.length, missing: want.filter((t) => !found.includes(t)).map((t) => t.employee_id), trapListed };
}

// Free: request 1 for every mode, plus a simulated classic transcript to extrapolate the full run.
async function estimate() {
  const count = (tools: Anthropic.Beta.BetaToolUnion[], messages: Beta[]) =>
    client.messages.countTokens({ model: values.model, tools: tools as Anthropic.ToolUnion[], messages: messages as Anthropic.MessageParam[] })
      .then((r) => r.input_tokens);
  const q: Beta[] = [{ role: "user", content: QUESTION }];
  const first = { ptc: await count(toolsFor("ptc"), q), classic: await count(toolsFor("classic"), q) };
  const call = (id: string, name: string, input: object): Beta => ({ role: "assistant", content: [{ type: "tool_use", id, name, input }] });
  const result = (id: string, name: string, input: Record<string, unknown>): Beta =>
    ({ role: "user", content: [{ type: "tool_result", tool_use_id: id, content: runTool(name, input) }] });
  const afterList = [...q, call("toolu_list", "list_employees", {}), result("toolu_list", "list_employees", {})];
  const one = { employee_id: "E-1001", month: MONTH };
  const afterOne = [...afterList, call("toolu_h1", "get_employee_hours", one), result("toolu_h1", "get_employee_hours", one)];
  const [r2, r3] = [await count(toolsFor("classic"), afterList), await count(toolsFor("classic"), afterOne)];
  const perResult = r3 - r2;
  // seq: request k (k ≥ 2) carries the list result plus (k-2) timesheets.
  let seqTotal = first.classic;
  for (let k = 2; k <= 42; k++) seqTotal += r2 + (k - 2) * perResult;
  // classic with parallel calls: 1) question 2) + list 3) + 40 timesheets at once.
  const ids = employees().map((e) => e.employee_id);
  const parallel: Beta[] = [...afterList,
    { role: "assistant", content: ids.map((id, i) => ({ type: "tool_use" as const, id: `toolu_p${i}`, name: "get_employee_hours", input: { employee_id: id, month: MONTH } })) },
    { role: "user", content: ids.map((id, i) => ({ type: "tool_result" as const, tool_use_id: `toolu_p${i}`, content: runTool("get_employee_hours", { employee_id: id, month: MONTH }) })) }];
  const r3par = await count(toolsFor("classic"), parallel);
  const parTotal = first.classic + r2 + r3par;
  // seq + automatic cache: each request reads the previous prefix and writes only the new part.
  const seqCached = (() => {
    let usdIn = first.classic * PRICE.write, prev = first.classic;
    for (let k = 2; k <= 42; k++) { const t = r2 + (k - 2) * perResult; usdIn += prev * PRICE.read + (t - prev) * PRICE.write; prev = t; }
    return usdIn / 1e6;
  })();
  const $ = (tok: number) => `$${((tok * PRICE.in) / 1e6).toFixed(3)}`;
  console.log(`Modelo ${values.model} · countTokens (gratis)`);
  console.log(`  Solicitud 1 · classic/seq: ${first.classic} tokens · ptc: ${first.ptc} (+${first.ptc - first.classic} por la herramienta de ejecución de código)`);
  console.log(`  Resultado de list_employees: ${r2 - first.classic} tokens · una hoja de horas: ${perResult} tokens`);
  console.log(`\nProyección de tokens de entrada (sin contar salida ni pensamiento):`);
  console.log(`  seq  (42 solicitudes, 1 llamada por respuesta): ${seqTotal.toLocaleString()} tokens → ${$(seqTotal)}`);
  console.log(`  seq + caché automática:                           → $${seqCached.toFixed(3)} (lecturas ${PRICE.read}/MTok, escrituras ${PRICE.write}/MTok)`);
  console.log(`  classic con llamadas en paralelo (3 solicitudes): ${parTotal.toLocaleString()} tokens → ${$(parTotal)}`);
  console.log(`  ptc: ~3 solicitudes de ~${first.ptc}–${first.ptc + 2000} tokens (los resultados no entran al contexto) → ~${$(first.ptc * 3 + 4000)}`);
}

async function run() {
  const tools = toolsFor(mode);
  const messages: Beta[] = [{ role: "user", content: QUESTION }];
  let container: string | undefined;
  let spent = 0, requests = 0;
  const calls = { direct: 0, code: 0 }, log: object[] = [], t0 = Date.now();
  let resp: Anthropic.Beta.BetaMessage;
  console.log(`Modo ${mode}${values.cache ? " + caché" : ""} · ${values.model} · presupuesto $${BUDGET}\n`);
  while (true) {
    resp = await client.beta.messages.create({
      model: values.model, max_tokens: 16000, tools, messages,
      output_config: { effort: values.effort as "medium" },
      ...toolChoice(mode),
      ...(container ? { container } : {}),
      ...(values.cache ? { cache_control: { type: "ephemeral" as const } } : {}),
      ...(values.model === "claude-sonnet-5-5" ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });
    requests++;
    const u = resp.usage, cost = usd(u);
    spent += cost;
    const uses = resp.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const fromCode = uses.filter((b) => b.caller?.type !== "direct").length;
    calls.code += fromCode; calls.direct += uses.length - fromCode;
    const codeRuns = resp.content.filter((b) => b.type === "server_tool_use").length;
    console.log(`#${String(requests).padStart(2)} in ${String(u.input_tokens).padStart(6)}` +
      (values.cache ? ` · read ${String(u.cache_read_input_tokens ?? 0).padStart(6)} · write ${String(u.cache_creation_input_tokens ?? 0).padStart(5)}` : "") +
      ` · out ${String(u.output_tokens).padStart(5)} · ${resp.stop_reason}` +
      (uses.length ? ` · ${uses.length} llamada(s) ${fromCode ? "desde el script" : "directa(s)"}` : "") +
      (codeRuns ? ` · ${codeRuns} ejecución(es) de código` : "") + ` · $${spent.toFixed(3)}`);
    log.push({ request: requests, usage: u, stop: resp.stop_reason, calls: uses.map((b) => ({ name: b.name, input: b.input, caller: b.caller })) });
    if (resp.stop_reason !== "tool_use" && resp.stop_reason !== "pause_turn") break;
    if (spent > BUDGET) { console.log(`\n⛔ Presupuesto de $${BUDGET} superado: corto el bucle.`); break; }
    container = resp.container?.id ?? container;
    messages.push({ role: "assistant", content: resp.content });
    // Programmatic calls: the reply must hold only tool_result blocks (no text).
    if (resp.stop_reason === "tool_use")
      messages.push({ role: "user", content: uses.map((b) => ({ type: "tool_result" as const, tool_use_id: b.id, content: runTool(b.name, b.input as Record<string, unknown>) })) });
  }
  const secs = (Date.now() - t0) / 1000;
  const answer = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const g = grade(answer);
  const totalIn = log.reduce((s: number, l: any) => s + l.usage.input_tokens + (l.usage.cache_read_input_tokens ?? 0) + (l.usage.cache_creation_input_tokens ?? 0), 0);
  console.log(`\n${answer}\n`);
  console.log(`=== ${requests} solicitudes · ${calls.direct + calls.code} llamadas a herramientas (${calls.code} desde el script) · ` +
    `${totalIn.toLocaleString()} tokens de entrada en total · $${spent.toFixed(4)} · ${secs.toFixed(1)} s`);
  console.log(`    Encontró ${g.found}/${g.of}${g.missing.length ? ` (faltan ${g.missing.join(", ")})` : ""} · trampa ${trapEmployee().employee_id} (70.0%): ${g.trapListed ? "❌ la incluyó" : "✅ excluida"}`);
  if (resp.container) console.log(`    Contenedor ${resp.container.id} (expira ${resp.container.expires_at})`);
  fs.mkdirSync(OUT, { recursive: true });
  const file = `${OUT}/l8-${values.model}-${mode}${values.cache ? "-cache" : ""}.json`;
  fs.writeFileSync(file, JSON.stringify({ mode, model: values.model, cache: values.cache, requests, calls, totalIn, spent, secs, grade: g, answer, log }, null, 2));
  console.log(`    Guardado en ${file}`);
}

function truth() {
  console.log(`Por debajo del 70% en ${MONTH} (176 h disponibles):`);
  for (const t of groundTruth()) console.log(`  ${t.employee_id} ${t.name.padEnd(20)} ${(t.utilization * 100).toFixed(1)}% (${t.billable_hours} h)`);
  const t = trapEmployee();
  console.log(`Trampa: ${t.employee_id} ${t.name} = ${t.billable_hours} h → utilization ${t.utilization} (no está por debajo)`);
}

const cmd = positionals[0] ?? "estimate";
if (cmd === "truth") truth();
else if (cmd === "estimate") await estimate();
else if (cmd === "run") await run();
else throw new Error(`unknown command ${cmd} (truth | estimate | run)`);
