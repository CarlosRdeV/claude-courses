// Lesson 1: does Claude pick the right tools? Grades only the first response's tool_use blocks (tools never run).
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { CASES, type Case } from "./cases.ts";
import { TRICKY_CASES } from "./trickyCases.ts";
import { KIND_OF, LITE_RETURNS, TOOLSETS, type SetName } from "./toolsets.ts";

// Prices per token, checked on the pricing page 2026-12-15.
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-sonnet-5-5": { input: 2 / 1e6, output: 10 / 1e6 },
  "claude-sonnet-5": { input: 2 / 1e6, output: 10 / 1e6 }, // the course's model
  "claude-haiku-5-5": { input: 0.1 / 1e6, output: 0.5 / 1e6 },
  "claude-opus-5-5": { input: 4 / 1e6, output: 20 / 1e6 },
};
const BUDGET_USD = 1;
const SYSTEM =
  "You are Meridian's internal assistant. You answer employee questions about projects, permits and billing. Today is 2026-12-15.";
const OUT = "out/tool-use";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    sets: { type: "string", default: "lite,full" },
    limit: { type: "string" },
    run: { type: "boolean", default: false },
    model: { type: "string", default: "claude-sonnet-5-5" },
    cases: { type: "string", default: "base" }, // base | tricky
  },
});
const MODEL = values.model;
assert.ok(MODEL in PRICES, `unknown model: ${MODEL}`);
const PRICE = PRICES[MODEL];
// Server-side refusal fallback: on by default where supported; the report flags any case it served.
const FALLBACK = ["claude-sonnet-5-5", "claude-opus-5-5"].includes(MODEL);
const command = positionals[0] ?? "check";
const sets = values.sets.split(",") as SetName[];
for (const s of sets) assert.ok(s in TOOLSETS, `unknown set: ${s}`);
assert.ok(["base", "tricky"].includes(values.cases), `unknown --cases: ${values.cases}`);
const ALL = values.cases === "tricky" ? TRICKY_CASES : CASES;
const cases = values.limit ? ALL.slice(0, Number(values.limit)) : ALL;

const client = new Anthropic();

type Call = { name: string; input: Record<string, unknown> };
type Result = {
  case: string; calls: Call[]; text: string; input_tokens: number; output_tokens: number;
  stop_reason: string | null; fallback: boolean;
};

const request = (set: SetName, c: Case) => ({
  model: MODEL,
  system: SYSTEM,
  tools: TOOLSETS[set],
  messages: [{ role: "user" as const, content: c.q }],
});

// Expected (tool, id) pairs for one set; lite project questions may need several overlapping tools.
function expectedCalls(set: SetName, c: Case) {
  const out: { name: string; id: string; fields?: string[] }[] = [];
  for (const e of c.expect) {
    if (e.kind === "permit") out.push({ name: set === "lite" ? "get_permits" : "get_permit_status", id: e.id });
    else if (e.kind === "billing") out.push({ name: set === "lite" ? "get_billing" : "get_billing_summary", id: e.id });
    else if (set !== "lite") out.push({ name: "lookup_project_status", id: e.id, fields: e.fields });
    else {
      const tools = Object.entries(LITE_RETURNS)
        .filter(([, returns]) => e.fields!.some((f) => (returns as readonly string[]).includes(f)))
        .map(([name]) => name);
      for (const name of tools) out.push({ name, id: e.id });
    }
  }
  return out;
}

function grade(set: SetName, c: Case, calls: Call[]) {
  const problems: string[] = [];
  const notes: string[] = [];
  const left = [...calls];
  for (const exp of expectedCalls(set, c)) {
    const i = left.findIndex((k) => k.name === exp.name && k.input.project_id === exp.id);
    if (i === -1) {
      const sameTool = left.find((k) => k.name === exp.name);
      problems.push(sameTool ? `id ${JSON.stringify(sameTool.input.project_id)} ≠ ${exp.id}` : `falta ${exp.name}(${exp.id})`);
      if (sameTool) left.splice(left.indexOf(sameTool), 1);
      continue;
    }
    const [call] = left.splice(i, 1);
    if (exp.fields) {
      const got = call.input.fields as string[] | undefined;
      if (!got) notes.push("sin fields");
      else if (!exp.fields.every((f) => got.includes(f))) problems.push(`fields ${got.join("+")} no incluye ${exp.fields.join("+")}`);
      else if (got.length > exp.fields.length) notes.push(`fields de más: ${got.join("+")}`);
    }
  }
  for (const k of left) problems.push(`llamada de más: ${k.name}(${JSON.stringify(k.input.project_id)}) [${KIND_OF[k.name] ?? "?"}]`);
  const fieldsExact = !notes.some((n) => n.startsWith("fields") || n === "sin fields");
  return { ok: problems.length === 0, problems, notes, fieldsExact };
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

const cost = (r: { input_tokens: number; output_tokens: number }) => r.input_tokens * PRICE.input + r.output_tokens * PRICE.output;
const file = (set: SetName) => `${OUT}/l1-${MODEL}-${values.cases === "tricky" ? "tricky-" : ""}${set}.json`;

async function estimate() {
  let total = 0;
  for (const set of sets) {
    const counts = await pool(cases, 5, async (c) => (await client.messages.countTokens(request(set, c))).input_tokens);
    const input = counts.reduce((a, b) => a + b, 0);
    // Output guess: ~300 tokens per case (tool call + adaptive thinking).
    const usd = input * PRICE.input + cases.length * 300 * PRICE.output;
    total += usd;
    console.log(`${MODEL} · ${set.padEnd(10)} ${TOOLSETS[set].length} herramientas · ${counts[0]} tokens de entrada por pregunta · ${input} en total · ~$${usd.toFixed(3)}`);
  }
  console.log(`Total estimado: ~$${total.toFixed(2)} (${cases.length} preguntas × ${sets.length} conjuntos)`);
}

async function run() {
  fs.mkdirSync(OUT, { recursive: true });
  let spent = 0;
  for (const set of sets) {
    const results = await pool(cases, 5, async (c): Promise<Result> => {
      assert.ok(spent < BUDGET_USD, `tope de $${BUDGET_USD} alcanzado`);
      const msg = await client.beta.messages.create({
        ...request(set, c),
        max_tokens: 16000,
        ...(FALLBACK ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      });
      const r: Result = {
        case: c.id,
        calls: msg.content.filter((b) => b.type === "tool_use").map((b) => ({ name: b.name, input: b.input as Record<string, unknown> })),
        text: msg.content.filter((b) => b.type === "text").map((b) => b.text).join(" ").slice(0, 200),
        input_tokens: msg.usage.input_tokens,
        output_tokens: msg.usage.output_tokens,
        stop_reason: msg.stop_reason,
        fallback: (msg.usage.iterations ?? []).some((it) => it.type === "fallback_message"),
      };
      spent += cost(r);
      return r;
    });
    fs.writeFileSync(file(set), JSON.stringify(results, null, 2));
    console.log(`${set}: guardado en ${file(set)} · gasto acumulado $${spent.toFixed(3)}`);
  }
  report();
}

function report() {
  for (const set of sets) {
    if (!fs.existsSync(file(set))) {
      console.log(`${set}: sin resultados (falta ejecutar run --run)`);
      continue;
    }
    const results: Result[] = JSON.parse(fs.readFileSync(file(set), "utf8"));
    let ok = 0;
    let usd = 0;
    let calls = 0;
    let exact = 0;
    console.log(`\n== ${MODEL} · ${set} (${TOOLSETS[set].length} herramientas) ==`);
    for (const r of results) {
      const c = ALL.find((k) => k.id === r.case)!;
      const g = grade(set, c, r.calls);
      ok += Number(g.ok);
      usd += cost(r);
      calls += r.calls.length;
      exact += Number(g.ok && g.fieldsExact);
      if (r.fallback || r.stop_reason === "refusal") g.notes.push(`⚠️ ${r.fallback ? "respondió el modelo de respaldo" : "rechazo"}`);
      if (!g.ok || g.notes.length) console.log(`${g.ok ? "✅" : "❌"} ${r.case} ${[...g.problems, ...g.notes].join("; ")}`);
    }
    console.log(`Puntuación: ${ok}/${results.length} (${Math.round((100 * ok) / results.length)}%) · fields exactos: ${exact}/${results.length} · ${calls} llamadas · $${usd.toFixed(3)}`);
  }
}

// Course claim: an input_example that breaks input_schema returns a 400. Two cases: enum and pattern.
async function examples() {
  const base = TOOLSETS.full[0];
  const variants: [string, Anthropic.Tool][] = [
    ["enum inválido", { ...base, input_examples: [{ project_id: "MEG-2026-0142", fields: ["budget"] }] }],
    ["falta required", { ...base, input_examples: [{ fields: ["phase"] }] }],
    [
      "pattern roto",
      {
        ...base,
        input_schema: { type: "object", properties: { project_id: { type: "string", pattern: "^MEG-\\d{4}-\\d{4}$" } }, required: ["project_id"] },
        input_examples: [{ project_id: "0142" }],
      },
    ],
  ];
  for (const [label, tool] of variants) {
    const params = { model: MODEL, tools: [tool], messages: [{ role: "user" as const, content: "hi" }] };
    for (const [where, call] of [
      ["countTokens", () => client.messages.countTokens(params)],
      ["create", () => client.messages.create({ ...params, max_tokens: 1 })],
    ] as const) {
      try {
        await call();
        console.log(`${label.padEnd(15)} ${where.padEnd(11)} → aceptado`);
      } catch (e) {
        if (e instanceof Anthropic.BadRequestError) console.log(`${label.padEnd(15)} ${where.padEnd(11)} → 400: ${e.message.slice(0, 140)}`);
        else throw e;
      }
    }
  }
}

const COMMANDS: Record<string, () => unknown> = {
  check: () => {
    for (const set of sets) console.log(`${set}: ${TOOLSETS[set].map((t) => t.name).join(", ")}`);
    console.log(`${cases.length} preguntas; ${cases.filter((c) => c.expect.length === 0).length} sin herramienta`);
  },
  estimate,
  report,
  run: () => (values.run ? run() : console.log("Comando de pago: agrega --run. Antes: estimate.")),
  examples: () => (values.run ? examples() : console.log("Comando de pago (~$0.01): agrega --run.")),
};
assert.ok(command in COMMANDS, `comando desconocido: ${command}`);
await COMMANDS[command]();
