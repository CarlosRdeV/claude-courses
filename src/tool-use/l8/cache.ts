// Lesson 8 (part 2): prompt caching for repeated tool definitions.
// 8 one-shot questions against a 14-tool agent, with and without a cache breakpoint.
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { QUESTIONS8, TOOLS14 } from "./tools14.js";

const MODEL = "claude-sonnet-5-5";
const P = { in: 2, out: 10, read: 0.1, write5m: 2.5, write1h: 4 }; // per MTok
const OUT = "out/tool-use";
const CONDS = ["none", "tools", "auto"] as const;
type Cond = (typeof CONDS)[number];

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { conds: { type: "string", default: CONDS.join(",") }, ttl: { type: "string", default: "5m" } },
});
assert.ok(["5m", "1h"].includes(values.ttl), "--ttl must be 5m or 1h");
const client = new Anthropic();

// A per-run tag in the first tool keeps runs from reading each other's cache (and shows that any tool edit misses).
function toolsWith(tag: string, cond: Cond, tools = TOOLS14): Anthropic.Beta.BetaTool[] {
  const out = tools.map((t, i) => (i === 0 ? { ...t, description: `${t.description} [${tag}]` } : { ...t }));
  if (cond === "tools") out[out.length - 1] = { ...out[out.length - 1]!, cache_control: { type: "ephemeral", ...(values.ttl === "1h" ? { ttl: "1h" as const } : {}) } };
  return out;
}

async function ask(tools: Anthropic.Beta.BetaTool[], question: string, auto: boolean) {
  const r = await client.beta.messages.create({
    model: MODEL, max_tokens: 16000, tools,
    output_config: { effort: "low" },
    messages: [{ role: "user", content: question }],
    ...(auto ? { cache_control: { type: "ephemeral" as const } } : {}),
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
  });
  const u = r.usage;
  const read = u.cache_read_input_tokens ?? 0, write = u.cache_creation_input_tokens ?? 0;
  const inUsd = (u.input_tokens * P.in + read * P.read + write * (values.ttl === "1h" ? P.write1h : P.write5m)) / 1e6;
  return { input: u.input_tokens, read, write, out: u.output_tokens, inUsd, outUsd: (u.output_tokens * P.out) / 1e6, stop: r.stop_reason };
}
const row = (i: number | string, x: Awaited<ReturnType<typeof ask>>) =>
  `  ${String(i).padStart(2)} · in ${String(x.input).padStart(5)} · read ${String(x.read).padStart(5)} · write ${String(x.write).padStart(5)} · out ${String(x.out).padStart(4)} · entrada $${x.inUsd.toFixed(5)}`;

async function estimate() {
  const count = (tools: Anthropic.Beta.BetaTool[], q = "x") =>
    client.messages.countTokens({ model: MODEL, tools: tools as Anthropic.Tool[], messages: [{ role: "user", content: q }] }).then((r) => r.input_tokens);
  const all = await count(TOOLS14);
  const bare = await client.messages.countTokens({ model: MODEL, messages: [{ role: "user", content: "x" }] }).then((r) => r.input_tokens);
  const qs = await Promise.all(QUESTIONS8.map((q) => count(TOOLS14, q)));
  const sum = qs.reduce((a, b) => a + b, 0);
  const defs = all - bare;
  console.log(`14 herramientas: ${defs} tokens de definiciones (el curso: 3,305) · solicitud promedio ${Math.round(sum / 8)} tokens`);
  const noCache = (sum * P.in) / 1e6;
  const withCache = (defs * P.write5m + 7 * defs * P.read + (sum - 8 * defs) * P.in) / 1e6;
  console.log(`Entrada de 8 preguntas · sin caché ≈ $${noCache.toFixed(4)} · con caché (1 escritura + 7 lecturas) ≈ $${withCache.toFixed(4)}`);
  const out = (150 * 8 * P.out) / 1e6;
  console.log(`Salida (~150 tokens × 8) ≈ $${out.toFixed(3)} por condición → run completo (none + tools + auto) ≈ $${(noCache + 2 * withCache + 3 * out).toFixed(2)}`);
  for (let k = 1; k <= 14; k++) console.log(`  primeras ${String(k).padStart(2)} herramientas: ${(await count(TOOLS14.slice(0, k))) - bare} tokens`);
}

async function run() {
  const conds = values.conds.split(",") as Cond[];
  conds.forEach((c) => assert.ok(CONDS.includes(c), `unknown cond ${c}`));
  const results: Record<string, unknown> = {};
  for (const cond of conds) {
    const tag = `run-${Date.now().toString(36)}`;
    const tools = toolsWith(tag, cond);
    console.log(`\n== ${cond === "none" ? "sin caché" : cond === "tools" ? `cache_control en la última herramienta (ttl ${values.ttl})` : "caché automática (cache_control en la solicitud)"}`);
    const rows = [];
    for (const [i, q] of QUESTIONS8.entries()) {
      const x = await ask(tools, q, cond === "auto");
      rows.push(x);
      console.log(row(i + 1, x));
    }
    const inUsd = rows.reduce((s, x) => s + x.inUsd, 0), outUsd = rows.reduce((s, x) => s + x.outUsd, 0);
    console.log(`  → entrada $${inUsd.toFixed(4)} · salida $${outUsd.toFixed(4)} · total $${(inUsd + outUsd).toFixed(4)}`);
    results[cond] = { rows, inUsd, outUsd };
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(`${OUT}/l8-cache.json`, JSON.stringify(results, null, 2));
}

// Three traps from the lesson, each with 2–3 cheap requests.
async function probe() {
  const q = QUESTIONS8[0]!;
  const tag = `probe-${Date.now().toString(36)}`;
  // 1) Minimum prefix: the course says 1,024 on Sonnet 5; the skill says 512 on Sonnet 5.5.
  //    ~300-token system prompt (below 512) and 2 tools (~920 tokens: between 512 and 1,024).
  const shortSystem = [{ type: "text" as const, text: `${tag} ` + "Eres el asistente de operaciones de Meridian. Responde en español, breve y con cifras. ".repeat(14), cache_control: { type: "ephemeral" as const } }];
  console.log("\nPrefijo corto (system ~300 tokens, sin herramientas):");
  for (let i = 1; i <= 2; i++) {
    const r = await client.beta.messages.create({ model: MODEL, max_tokens: 16000, output_config: { effort: "low" }, system: shortSystem,
      messages: [{ role: "user", content: "¿Qué hace Meridian? Una línea." }], betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
    const u = r.usage;
    console.log(`  ${i} · in ${u.input_tokens} · read ${u.cache_read_input_tokens ?? 0} · write ${u.cache_creation_input_tokens ?? 0} · out ${u.output_tokens}`);
  }
  const two = toolsWith(`${tag}-k2`, "tools", TOOLS14.slice(0, 2));
  console.log("\nPrefijo de 2 herramientas (~920 tokens: < 1,024 del curso, > 512):");
  for (let i = 1; i <= 2; i++) console.log(row(i, await ask(two, q, false)));
  // 2) Editing one tool definition after the cache is warm.
  console.log("\nCambio de una definición con la caché caliente:");
  const warm = toolsWith(`${tag}-edit`, "tools");
  console.log(row(1, await ask(warm, q, false)));
  console.log(row(2, await ask(warm, q, false)));
  const edited = warm.map((t) => (t.name === "list_invoices" ? { ...t, description: t.description + " Amounts in CAD." } : t));
  console.log(row("3*", await ask(edited, q, false)) + "  ← list_invoices editada");
}

const cmd = positionals[0] ?? "estimate";
if (cmd === "estimate") await estimate();
else if (cmd === "run") await run();
else if (cmd === "probe") await probe();
else throw new Error(`unknown command ${cmd} (estimate | run | probe)`);
