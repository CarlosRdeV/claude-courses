// Lesson 4: streaming tool calls. Show the chosen tool as soon as its block opens, instead of a frozen spinner.
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

const MODEL = "claude-sonnet-5-5"; // the course used claude-sonnet-5
const PRICE = { input: 2 / 1e6, output: 10 / 1e6 };
const BUDGET_USD = 1;
const SYSTEM = "You are Meridian's support assistant for employee questions about projects. Answer in Spanish, in two or three sentences.";
const QUESTION = "¿Cuál es el estado del trabajo de la estación de bombeo?";
const OUT = "out/tool-use";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { run: { type: "boolean", default: false }, reps: { type: "string", default: "2" } },
});
const client = new Anthropic();
let spent = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const obj = (props: Record<string, object>) => ({ type: "object" as const, properties: props, required: Object.keys(props), additionalProperties: false });

// Two dependent lookups: the question names the project, so Claude must find its job number first.
const TOOLS: Anthropic.Tool[] = [
  {
    name: "find_project",
    description: "Finds a Meridian project by its name or a description (e.g. 'pump station') and returns its job number. Use it when the user names a project but gives no job number.",
    input_schema: obj({ query: { type: "string", description: "Project name or description." } }),
  },
  {
    name: "lookup_project_status",
    description: "Returns phase, schedule status, lead and deadline of one Meridian project. Requires the full job number from find_project.",
    input_schema: obj({ project_id: { type: "string", description: "Full job number, e.g. MEG-2026-0142." } }),
  },
];
const HANDLERS: Record<string, (input: Record<string, string>) => Promise<string>> = {
  async find_project() {
    await sleep(1500);
    return JSON.stringify({ project_id: "MEG-2026-0142", name: "North Bank pump station" });
  },
  async lookup_project_status({ project_id }) {
    await sleep(1500);
    return JSON.stringify({ project_id, phase: "commissioning", schedule: "2 weeks behind", lead: "A. Ortega", deadline: "2027-02-15" });
  },
};
// Tool name -> words for the user (the course's STATUS dict).
const STATUS: Record<string, string> = { find_project: "Buscando proyecto...", lookup_project_status: "Consultando el estado del proyecto..." };

// The UI: one status line, printed with the time since the user asked.
class Screen {
  private t0 = performance.now();
  private last = "";
  readonly log: { t: number; status: string }[] = [];
  at = () => (performance.now() - this.t0) / 1000;
  status(s: string) {
    if (s === this.last) return;
    this.last = s;
    this.log.push({ t: this.at(), status: s });
    console.log(`  [${this.at().toFixed(1).padStart(5)} s] ${s}`);
  }
}

type Mode = "blocking" | "stream" | "stream-thinking";

async function request(params: Anthropic.MessageCreateParamsNonStreaming, mode: Mode, screen: Screen): Promise<Anthropic.Message> {
  if (mode === "blocking") {
    screen.status("pensando..."); // nothing else to show until the whole response is back
    return client.messages.create(params);
  }
  const stream = client.messages.stream(params);
  let answerStarted = false;
  for await (const ev of stream) {
    if (ev.type === "content_block_start") {
      const b = ev.content_block;
      // The tool name arrives in the first event of its block, before its input.
      if (b.type === "tool_use") screen.status(STATUS[b.name] ?? `Usando ${b.name}...`);
      // Extra over the course: thinking blocks arrive (empty) before the tool; say so instead of staying still.
      else if (b.type === "thinking" && mode === "stream-thinking") screen.status("Pensando...");
    } else if (ev.type === "content_block_delta" && ev.delta.type === "text_delta" && !answerStarted) {
      answerStarted = true;
      screen.status("Escribiendo respuesta...");
    }
  }
  return stream.finalMessage(); // same object as messages.create: the rest of the loop does not change
}

async function ask(mode: Mode) {
  const screen = new Screen();
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: QUESTION }];
  for (let step = 0; step < 6; step++) {
    assert.ok(spent < BUDGET_USD, `tope de $${BUDGET_USD} alcanzado`);
    const msg = await request({ model: MODEL, max_tokens: 16000, system: SYSTEM, tools: TOOLS, messages }, mode, screen);
    spent += msg.usage.input_tokens * PRICE.input + msg.usage.output_tokens * PRICE.output;
    messages.push({ role: "assistant", content: msg.content });
    if (msg.stop_reason !== "tool_use") {
      const answer = msg.content.filter((b) => b.type === "text").map((b) => b.text).join(" ");
      screen.status(`✔ ${answer.slice(0, 90)}…`);
      return screen;
    }
    const calls = msg.content.filter((b) => b.type === "tool_use");
    const results = await Promise.all(
      calls.map(async (c): Promise<Anthropic.ToolResultBlockParam> => ({ type: "tool_result", tool_use_id: c.id, content: await HANDLERS[c.name](c.input as Record<string, string>) })),
    );
    messages.push({ role: "user", content: results });
  }
  throw new Error("demasiados pasos");
}

// What the user sees: time to the first status change after "asking", and to the answer.
async function compare() {
  const rows: { mode: Mode; firstUpdate: number; answer: number; updates: number }[] = [];
  for (const mode of ["blocking", "stream", "stream-thinking"] as Mode[]) {
    for (let r = 0; r < Number(values.reps); r++) {
      console.log(`\n${mode} #${r + 1}`);
      const s = await ask(mode);
      // log[0] is the first status; in blocking it is "pensando..." at 0 s, so count from the second entry.
      const firstReal = mode === "blocking" ? s.log[s.log.length - 1].t : s.log[0].t;
      rows.push({ mode, firstUpdate: firstReal, answer: s.log[s.log.length - 1].t, updates: s.log.length });
    }
  }
  console.log("\nModo             1.ª señal   respuesta   líneas de estado");
  for (const r of rows) console.log(`${r.mode.padEnd(16)} ${r.firstUpdate.toFixed(1).padStart(6)} s ${r.answer.toFixed(1).padStart(8)} s ${String(r.updates).padStart(10)}`);
  console.log(`gasto $${spent.toFixed(3)}`);
}

// eager_input_streaming: does a long tool input stream as it is written, or arrive in one burst at the end?
const ReportInput = z.object({ project_id: z.string(), report: z.string() }).strict();
async function eager() {
  const results: Record<string, unknown>[] = [];
  for (const eagerOn of [false, true]) {
    for (let r = 0; r < Number(values.reps); r++) {
      const tool: Anthropic.Tool = {
        name: "save_site_report",
        description: "Saves a written site report for a Meridian project.",
        input_schema: obj({ project_id: { type: "string" }, report: { type: "string", description: "Full report text, around 250 words." } }),
        ...(eagerOn ? { eager_input_streaming: true } : {}),
      };
      const t0 = performance.now();
      const at = () => (performance.now() - t0) / 1000;
      let start = 0, first = 0, last = 0, deltas = 0;
      const stream = client.messages.stream({
        model: MODEL,
        max_tokens: 16000,
        system: SYSTEM,
        tools: [tool],
        messages: [{ role: "user", content: "Escribe un informe de unas 250 palabras sobre el avance de la estación de bombeo MEG-2026-0142 (puesta en marcha, 2 semanas de retraso) y guárdalo." }],
      });
      for await (const ev of stream) {
        if (ev.type === "content_block_start" && ev.content_block.type === "tool_use") start = at();
        if (ev.type === "content_block_delta" && ev.delta.type === "input_json_delta") {
          deltas++;
          if (!first) first = at();
          last = at();
        }
      }
      const msg = await stream.finalMessage();
      spent += msg.usage.input_tokens * PRICE.input + msg.usage.output_tokens * PRICE.output;
      const call = msg.content.find((b) => b.type === "tool_use");
      // With eager on the API no longer validates the input: check it ourselves before running the tool.
      const valid = call ? ReportInput.safeParse(call.input).success : false;
      const row = { eager: eagerOn, rep: r + 1, tool_start: start, first_delta: first, last_delta: last, silent_gap: first - start, deltas, valid, stop: msg.stop_reason };
      results.push(row);
      console.log(
        `eager=${String(eagerOn).padEnd(5)} #${r + 1}: bloque abre ${start.toFixed(1)} s · 1.er fragmento ${first.toFixed(1)} s (silencio ${(first - start).toFixed(1)} s) · último ${last.toFixed(1)} s · ${deltas} fragmentos · entrada válida: ${valid} · ${msg.stop_reason}`,
      );
    }
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(`${OUT}/l4-eager.json`, JSON.stringify(results, null, 2));
  console.log(`gasto $${spent.toFixed(3)}`);
}

async function estimate() {
  const n = await client.messages.countTokens({ model: MODEL, system: SYSTEM, tools: TOOLS, messages: [{ role: "user", content: QUESTION }] });
  console.log(`Primera solicitud de una pregunta: ${n.input_tokens} tokens de entrada`);
}

const PAID: Record<string, () => Promise<void>> = { compare, eager };
const command = positionals[0] ?? "estimate";
if (command === "estimate") await estimate();
else if (command in PAID) await (values.run ? PAID[command]() : Promise.resolve(console.log("Comando de pago: agrega --run.")));
else assert.fail(`comando desconocido: ${command}`);
