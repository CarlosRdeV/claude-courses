// Lesson 2: strict tool use. Send 100 stamp requests, validate every tool call with the backend's Zod schema.
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { buildRequests, type StampCase } from "./requests.ts";
import { StampRequest, generatedSchema, generatedTool, handTool, rawSchema } from "./validator.ts";

const MODEL = "claude-haiku-5-5"; // the course used claude-haiku-4-5
const PRICE = { input: 0.1 / 1e6, output: 0.5 / 1e6 }; // prompts up to 100K tokens
const BUDGET_USD = 0.5;
const SYSTEM = "You are Meridian's drawing-office assistant. For each stamp request, call queue_stamp_request once.";
const OUT = "out/tool-use";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    modes: { type: "string", default: "hand,generated" },
    limit: { type: "string" },
    run: { type: "boolean", default: false },
  },
});

// hand: drifted schema, strict off (the course's first run). generated: from the validator, strict on (second run).
// Extras that isolate each half: hand-strict (strict alone) and generated-loose (schema alone).
const MODES: Record<string, Anthropic.Tool> = {
  hand: handTool,
  generated: generatedTool,
  "hand-strict": { ...handTool, strict: true, input_schema: { ...handTool.input_schema, additionalProperties: false } },
  "generated-loose": { ...generatedTool, strict: false },
};
const modes = values.modes.split(",");
for (const m of modes) assert.ok(m in MODES, `unknown mode: ${m}`);
const all = buildRequests();
const cases = values.limit ? all.slice(0, Number(values.limit)) : all;
const client = new Anthropic();

const request = (tool: Anthropic.Tool, c: StampCase) => ({
  model: MODEL,
  system: SYSTEM,
  tools: [tool],
  messages: [{ role: "user" as const, content: c.text }],
});
const cost = (u: { input_tokens: number; output_tokens: number }) => u.input_tokens * PRICE.input + u.output_tokens * PRICE.output;
const file = (mode: string) => `${OUT}/l2-${MODEL}-${mode}.json`;

type Result = { id: string; input: unknown; stop_reason: string | null; input_tokens: number; output_tokens: number };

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

async function estimate() {
  for (const m of modes) {
    const counts = await pool(cases, 5, async (c) => (await client.messages.countTokens(request(MODES[m], c))).input_tokens);
    const input = counts.reduce((a, b) => a + b, 0);
    const usd = input * PRICE.input + cases.length * 300 * PRICE.output; // ~300 output tokens per call, a guess
    console.log(`${m.padEnd(16)} ${counts[0]} tokens de entrada por solicitud · ${input} en total · ~$${usd.toFixed(3)}`);
  }
}

async function run() {
  fs.mkdirSync(OUT, { recursive: true });
  let spent = 0;
  for (const m of modes) {
    const results = await pool(cases, 5, async (c): Promise<Result> => {
      assert.ok(spent < BUDGET_USD, `tope de $${BUDGET_USD} alcanzado`);
      const msg = await client.messages.create({ ...request(MODES[m], c), max_tokens: 16000 });
      const call = msg.content.find((b) => b.type === "tool_use");
      spent += cost(msg.usage);
      return { id: c.id, input: call?.input ?? null, stop_reason: msg.stop_reason, ...msg.usage };
    });
    fs.writeFileSync(file(m), JSON.stringify(results, null, 2));
    console.log(`${m}: guardado en ${file(m)} · gasto acumulado $${spent.toFixed(3)}`);
  }
  report();
}

function report() {
  for (const m of modes) {
    if (!fs.existsSync(file(m))) {
      console.log(`${m}: sin resultados`);
      continue;
    }
    const results: Result[] = JSON.parse(fs.readFileSync(file(m), "utf8"));
    const reasons = new Map<string, number>();
    let rejected = 0, noCall = 0, wrong = 0, nulls = 0, usd = 0;
    const wrongFields = new Map<string, number>();
    for (const r of results) {
      usd += cost(r);
      if (r.input === null) {
        noCall++;
        continue;
      }
      const parsed = StampRequest.safeParse(r.input);
      if (!parsed.success) {
        rejected++;
        for (const issue of parsed.error.issues) {
          const key = `${issue.path.join(".") || "(raíz)"}: ${issue.code}`;
          reasons.set(key, (reasons.get(key) ?? 0) + 1);
        }
        continue;
      }
      // Accepted by the validator: is it also the right data?
      const exp = all.find((c) => c.id === r.id)!.expect;
      if (parsed.data.pe_license_number === null) nulls++;
      const bad = (Object.keys(exp) as (keyof StampRequest)[]).filter((k) => parsed.data[k] !== exp[k]);
      if (bad.length) wrong++;
      for (const k of bad) wrongFields.set(k, (wrongFields.get(k) ?? 0) + 1);
    }
    console.log(`\n== ${m} (strict: ${MODES[m].strict ?? false}) ==`);
    console.log(`Rechazadas por el validador: ${rejected}/${results.length} · sin llamada: ${noCall} · $${usd.toFixed(3)}`);
    for (const [k, v] of [...reasons].sort((a, b) => b[1] - a[1])) console.log(`   ${v}× ${k}`);
    console.log(`Aceptadas con datos incorrectos: ${wrong}${wrongFields.size ? " → " + [...wrongFields].map(([k, v]) => `${k} ${v}×`).join(", ") : ""}`);
    console.log(`Aceptadas con licencia null: ${nulls} (esperadas: ${cases.filter((c) => c.expect.pe_license_number === null).length})`);
  }
}

// Course claims about what strict accepts. countTokens first (free); create only if countTokens lets it through.
async function probe() {
  const obj = (props: Record<string, object>, required: string[]) => ({ type: "object" as const, properties: props, required, additionalProperties: false });
  const many = (n: number, make: (i: number) => object) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`f${i}`, make(i)]));
  const nullable = { anyOf: [{ type: "string" }, { type: "null" }] };
  const variants: [string, Anthropic.Tool.InputSchema][] = [
    ["generado (pattern + anyOf)", generatedSchema],
    ["Zod crudo ($schema + límites de z.int())", rawSchema],
    ["minimum: 1", obj({ n: { type: "integer", minimum: 1 } }, ["n"])],
    ["maxLength: 10", obj({ s: { type: "string", maxLength: 10 } }, ["s"])],
    ["sin additionalProperties:false", { type: "object", properties: { s: { type: "string" } }, required: ["s"] }],
    ["16 anulables", obj(many(16, () => nullable), Object.keys(many(16, () => ({}))))],
    ["17 anulables", obj(many(17, () => nullable), Object.keys(many(17, () => ({}))))],
    ["24 opcionales", obj(many(24, () => ({ type: "string" })), [])],
    ["25 opcionales", obj(many(25, () => ({ type: "string" })), [])],
  ];
  for (const [label, schema] of variants) {
    const params = {
      model: MODEL,
      tools: [{ name: "t", description: "Test tool.", input_schema: schema, strict: true }],
      messages: [{ role: "user" as const, content: "hi" }],
    };
    let verdict = "";
    for (const [where, call] of [
      ["countTokens", () => client.messages.countTokens(params)],
      ["create", () => client.messages.create({ ...params, max_tokens: 1 })],
    ] as const) {
      try {
        await call();
        verdict = `aceptado (${where})`;
      } catch (e) {
        if (!(e instanceof Anthropic.BadRequestError)) throw e;
        verdict = `400 en ${where}: ${e.message.replace(/^400 /, "").slice(0, 150)}`;
        break;
      }
    }
    console.log(`${label.padEnd(42)} → ${verdict}`);
  }
}

// maxLength passed the probe: is it enforced, or only accepted? Ask for a 16-char value with maxLength 5.
async function maxlen() {
  const msg = await client.messages.create({
    model: MODEL,
    max_tokens: 16000,
    tools: [
      {
        name: "save_code",
        description: "Saves a code.",
        strict: true,
        input_schema: { type: "object", properties: { code: { type: "string", maxLength: 5 } }, required: ["code"], additionalProperties: false },
      },
    ],
    messages: [{ role: "user", content: "Call save_code with code exactly 'ABCDEFGHIJKLMNOP'." }],
  });
  const call = msg.content.find((b) => b.type === "tool_use");
  const code = (call?.input as { code?: string } | undefined)?.code;
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join(" ");
  console.log(`input: ${JSON.stringify(call?.input)} · longitud: ${code?.length} · $${cost(msg.usage).toFixed(5)}${text ? `\ntexto: ${text}` : ""}`);
}

const COMMANDS: Record<string, () => unknown> = {
  maxlen: () => (values.run ? maxlen() : console.log("Comando de pago (< $0.001): agrega --run.")),
  check: () => {
    for (const c of cases.slice(0, 5)) console.log(`${c.id} ${c.text}\n     → ${JSON.stringify(c.expect)}`);
    const bad = all.filter((c) => !StampRequest.safeParse(c.expect).success);
    console.log(`${all.length} solicitudes · ${all.filter((c) => c.expect.pe_license_number === null).length} sin licencia · esperados inválidos: ${bad.length}`);
  },
  estimate,
  report,
  run: () => (values.run ? run() : console.log("Comando de pago: agrega --run. Antes: estimate.")),
  probe: () => (values.run ? probe() : console.log("Comando de pago (< $0.01): agrega --run.")),
};
const command = positionals[0] ?? "check";
assert.ok(command in COMMANDS, `comando desconocido: ${command}`);
await COMMANDS[command]();
