// Lesson 5: code execution. Upload 12 CSVs with the Files API, mount them with container_upload,
// and let Claude answer from what its own Python prints.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import Anthropic, { toFile } from "@anthropic-ai/sdk";
import { CAPACITY, DATA_DIR, fileName, generate, groundTruth } from "./data.js";

const MODEL = "claude-sonnet-5-5"; // the course used claude-sonnet-5
const PRICE = { input: 2 / 1e6, output: 10 / 1e6 };
const BUDGET_USD = 1;
const MAX_RESUMES = 5;
const OUT = "out/tool-use";
const QUESTION =
  "Adjunto 12 archivos CSV, uno por estación de bombeo, con un año de lecturas de flujo horarias. " +
  "¿Alguna estación superó alguna vez su capacidad de diseño? Si fue así, ¿cuál y cuándo? Responde en español, breve.";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    tool: { type: "string", default: "20260120" }, // course version; 20260521 is the newest
    effort: { type: "string", default: "medium" },
    keep: { type: "boolean", default: false }, // keep uploaded files instead of deleting them
  },
});
assert.ok(["20260120", "20260521"].includes(values.tool), `unknown --tool: ${values.tool}`);
assert.ok(["low", "medium", "high"].includes(values.effort), `unknown --effort: ${values.effort}`);
const TOOLS = [{ type: `code_execution_${values.tool}`, name: "code_execution" }] as Anthropic.Beta.BetaToolUnion[];

const client = new Anthropic();
const paths = Array.from({ length: 12 }, (_, i) => path.join(DATA_DIR, fileName(i + 1)));
const cost = (u: { input_tokens: number; output_tokens: number }) => u.input_tokens * PRICE.input + u.output_tokens * PRICE.output;
const head = (s: string, n: number) => {
  const lines = s.trimEnd().split("\n");
  return lines.slice(0, n).join("\n") + (lines.length > n ? `\n… (+${lines.length - n} líneas)` : "");
};
const indent = (s: string) => s.replace(/^/gm, "    ");

function ensureData() {
  if (!paths.every((p) => fs.existsSync(p))) generate();
}

function truth() {
  ensureData();
  const kb = paths.reduce((s, p) => s + fs.statSync(p).size, 0) / 1024;
  console.log(`12 archivos en ${DATA_DIR} (${kb.toFixed(0)} KB, 8760 filas c/u)`);
  console.log(`Capacidades: ${CAPACITY.map((c, i) => `E${i + 1}=${c}`).join(" ")}`);
  console.log("Respuesta correcta (flujo > capacidad, horas consecutivas):");
  for (const e of groundTruth()) console.log(`  Estación ${e.station} (${e.capacity} L/s): ${e.start} → ${e.end}, ${e.hours} h, pico ${e.peak}`);
  console.log("Trampa: la estación 3 llega a 700.0 = su capacidad el 2025-08-09 (no la supera).");
}

// Free: what the question costs with code execution vs. pasting the CSVs into the prompt.
async function estimate() {
  ensureData();
  const base = await client.messages.countTokens({
    model: MODEL,
    tools: TOOLS as Anthropic.ToolUnion[],
    messages: [{ role: "user", content: QUESTION }],
  });
  const one = await client.messages.countTokens({
    model: MODEL,
    messages: [{ role: "user", content: `${QUESTION}\n\n${fileName(7)}:\n${fs.readFileSync(paths[6], "utf8")}` }],
  });
  const inline = one.input_tokens * 12;
  console.log(`Con ejecución de código: ${base.input_tokens} tokens de entrada en la 1.ª llamada (pregunta + herramienta).`);
  console.log(`  Cada ronda de código vuelve a leer el contexto; estimo 4–8 rondas × ~3–8K = 20–60K entrada + 2–5K salida.`);
  console.log(`  ≈ $${(20e3 * PRICE.input + 2e3 * PRICE.output).toFixed(2)}–$${(60e3 * PRICE.input + 5e3 * PRICE.output).toFixed(2)} en tokens; contenedor $0 (1 550 h gratis/mes).`);
  console.log(`Pegando los CSV en el prompt: 1 archivo = ${one.input_tokens} tokens → 12 ≈ ${inline} tokens ≈ $${(inline * PRICE.input).toFixed(2)} solo de entrada${inline > 1e6 ? " (¡no cabe en 1M de contexto!)" : ""}.`);
}

type Step = { kind: string; detail: string };

function show(content: Anthropic.Beta.BetaContentBlock[], steps: Step[]) {
  for (const b of content) {
    if (b.type === "text") {
      console.log(`\n💬 ${b.text}`);
      steps.push({ kind: "text", detail: b.text });
    } else if (b.type === "server_tool_use") {
      const inp = b.input as Record<string, unknown>;
      const code = String(inp.code ?? inp.command ?? `${inp.command ?? ""} ${inp.path ?? ""}`);
      console.log(`\n🛠  ${b.name}${inp.path ? ` ${inp.path}` : ""}\n${indent(head(code, 12))}`);
      steps.push({ kind: b.name, detail: JSON.stringify(inp) });
    } else if (b.type === "bash_code_execution_tool_result" || b.type === "code_execution_tool_result") {
      const r = b.content as { type: string; stdout?: string; stderr?: string; return_code?: number; error_code?: string };
      if (r.error_code) console.log(`  ❌ ${r.error_code}`);
      else {
        console.log(`  ↳ return_code ${r.return_code}${r.stdout ? `\n${indent(head(r.stdout, 15))}` : ""}${r.stderr ? `\n  stderr:\n${indent(head(r.stderr, 4))}` : ""}`);
      }
      steps.push({ kind: b.type, detail: JSON.stringify(r).slice(0, 2000) });
    } else if (b.type === "text_editor_code_execution_tool_result") {
      steps.push({ kind: b.type, detail: JSON.stringify(b.content).slice(0, 500) });
      console.log(`  ↳ (editor de archivos)`);
    } else if (b.type !== "thinking") {
      console.log(`  [${b.type}]`);
    }
  }
}

// Does the final answer name station 7 only, in April and May?
function grade(answer: string) {
  const STATION = /(?:estaci[oó]n|station[_ ]?)\s*0?(\d{1,2})\b/gi;
  const named = new Set([...answer.matchAll(STATION)].map((m) => Number(m[1])));
  // Other stations may be named only to rule them out ("la 03 ... no la superó").
  const blamesOther = answer
    .split(/(?<=[.!?\n])\s+/)
    .some((s) => [...s.matchAll(STATION)].some((m) => Number(m[1]) !== 7) && !/\bno\b|ninguna|igual/i.test(s));
  const checks = {
    "nombra la estación 7": named.has(7),
    "no culpa a otras (p. ej. la 3)": !blamesOther,
    "menciona abril": /abril|april|2025-04/i.test(answer),
    "menciona mayo": /mayo|may\b|2025-05/i.test(answer),
  };
  for (const [k, ok] of Object.entries(checks)) console.log(`${ok ? "✅" : "❌"} ${k}`);
  return checks;
}

async function run() {
  ensureData();
  console.log(`Modelo ${MODEL} · code_execution_${values.tool} · effort ${values.effort}`);
  // Step 1: Files API upload (free). Step 2: one container_upload block per file.
  const t0 = performance.now();
  const files = await Promise.all(
    paths.map(async (p) => client.files.upload({ file: await toFile(fs.createReadStream(p), path.basename(p), { type: "text/csv" }) })),
  );
  console.log(`Subidos ${files.length} archivos en ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  const steps: Step[] = [];
  const usage: object[] = [];
  let spent = 0;
  let containerId: string | undefined;
  try {
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      {
        role: "user",
        content: [{ type: "text", text: QUESTION }, ...files.map((f) => ({ type: "container_upload" as const, file_id: f.id }))],
      },
    ];
    const t1 = performance.now();
    let msg: Anthropic.Beta.BetaMessage;
    for (let i = 0; ; i++) {
      msg = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        output_config: { effort: values.effort as "low" | "medium" | "high" },
        tools: TOOLS,
        messages,
        ...(containerId ? { container: containerId } : {}),
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      containerId = msg.container?.id ?? containerId; // keep the last ID; a later response may omit it
      spent += cost(msg.usage);
      usage.push(msg.usage);
      show(msg.content, steps);
      console.log(`\n— respuesta ${i + 1}: stop_reason ${msg.stop_reason} · in ${msg.usage.input_tokens} · out ${msg.usage.output_tokens} · $${cost(msg.usage).toFixed(3)}`);
      if (msg.stop_reason !== "pause_turn") break;
      assert.ok(i < MAX_RESUMES, "turno sigue en pausa tras 5 reanudaciones");
      assert.ok(spent < BUDGET_USD, `presupuesto $${BUDGET_USD} agotado`);
      messages.push({ role: "assistant", content: msg.content }); // send it back unchanged; no "continue" text
    }
    const secs = (performance.now() - t1) / 1000;
    const fallback = (msg.usage.iterations ?? []).some((it) => it.type === "fallback_message");
    const answer = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    const rounds = steps.filter((s) => s.kind.endsWith("tool_result")).length;
    console.log(`\n=== ${rounds} ejecuciones · ${secs.toFixed(1)} s · contenedor ${containerId} (expira ${msg.container?.expires_at ?? "?"}) · $${spent.toFixed(3)}${fallback ? " · ⚠️ respondió el modelo de respaldo" : ""}`);
    console.log(`usage final: ${JSON.stringify(msg.usage.server_tool_use ?? {})}`);
    const checks = grade(answer);
    fs.mkdirSync(OUT, { recursive: true });
    const file = `${OUT}/l5-${MODEL}-${values.tool}-${values.effort}.json`;
    fs.writeFileSync(file, JSON.stringify({ tool: values.tool, effort: values.effort, secs, spent, containerId, answer, checks, steps, usage }, null, 2));
    console.log(`Guardado en ${file}`);
  } finally {
    if (!values.keep) {
      await Promise.all(files.map((f) => client.files.delete(f.id)));
      console.log(`Borrados ${files.length} archivos de la Files API`);
    }
  }
}

const command = positionals[0] ?? "truth";
if (command === "truth") truth();
else if (command === "estimate") await estimate();
else if (command === "run") await run();
else throw new Error(`unknown command: ${command} (truth | estimate | run)`);
