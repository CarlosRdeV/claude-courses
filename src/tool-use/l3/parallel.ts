// Lesson 3: parallel tool calls. Run every tool_use in a response, concurrently, and send all results in one user message.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { LATENCY_MS, SITES, TOOLS, makeHandlers } from "./tools.ts";

const MODEL = "claude-sonnet-5-5"; // the course used claude-sonnet-5
const PRICE = { input: 2 / 1e6, output: 10 / 1e6 };
const BUDGET_USD = 1;
const SYSTEM = "You are Meridian's field-operations assistant. Today is 2026-12-16. Answer in Spanish, in two or three sentences.";
const ask = (s: (typeof SITES)[number]) =>
  `¿El sitio ${s.site} (proyecto ${s.job}, permiso ${s.permit}) está listo para trabajo de campo mañana?`;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { run: { type: "boolean", default: false }, reps: { type: "string", default: "3" } },
});

const client = new Anthropic();
let spent = 0;
const now = () => performance.now();
const secs = (ms: number) => (ms / 1000).toFixed(1);

type Exec = "parallel" | "sequential";
// joined: one user message with every result (the course). split-user: one user message per result.
// split-history: rewrites the assistant turn as if Claude had asked for one tool at a time.
type Results = "joined" | "split-user" | "split-history";
type TurnStats = { modelMs: number; toolMs: number; callsPerResponse: number[]; answer: string };

async function runTool(call: Anthropic.ToolUseBlock, handlers: ReturnType<typeof makeHandlers>): Promise<Anthropic.ToolResultBlockParam> {
  const result: Anthropic.ToolResultBlockParam = { type: "tool_result", tool_use_id: call.id };
  try {
    result.content = await handlers[call.name](call.input as Record<string, string>);
  } catch (exc) {
    // A failed tool becomes a result: the loop keeps going and the other results survive.
    result.content = `${call.name} failed: ${(exc as Error).message}`;
    result.is_error = true;
  }
  return result;
}

async function turn(messages: Anthropic.MessageParam[], exec: Exec, mode: Results, failPermits = false): Promise<TurnStats> {
  const handlers = makeHandlers({ failPermits });
  const stats: TurnStats = { modelMs: 0, toolMs: 0, callsPerResponse: [], answer: "" };
  for (let step = 0; step < 6; step++) {
    assert.ok(spent < BUDGET_USD, `tope de $${BUDGET_USD} alcanzado`);
    let t = now();
    const resp = await client.messages.create({ model: MODEL, max_tokens: 16000, system: SYSTEM, tools: TOOLS, messages });
    stats.modelMs += now() - t;
    spent += resp.usage.input_tokens * PRICE.input + resp.usage.output_tokens * PRICE.output;

    const calls = resp.content.filter((b) => b.type === "tool_use"); // every tool_use, not just the first
    if (resp.stop_reason !== "tool_use") {
      messages.push({ role: "assistant", content: resp.content });
      stats.answer = resp.content.filter((b) => b.type === "text").map((b) => b.text).join(" ");
      return stats;
    }
    stats.callsPerResponse.push(calls.length);

    t = now();
    const results =
      exec === "parallel"
        ? await Promise.all(calls.map((c) => runTool(c, handlers)))
        : await calls.reduce<Promise<Anthropic.ToolResultBlockParam[]>>(async (acc, c) => [...(await acc), await runTool(c, handlers)], Promise.resolve([]));
    stats.toolMs += now() - t;

    if (mode === "joined") {
      messages.push({ role: "assistant", content: resp.content }, { role: "user", content: results });
    } else if (mode === "split-user") {
      messages.push({ role: "assistant", content: resp.content }, ...results.map((r) => ({ role: "user" as const, content: [r] })));
    } else {
      // Non-tool blocks (thinking, text) stay with the first call; each later call gets its own assistant turn.
      const others = resp.content.filter((b) => b.type !== "tool_use");
      calls.forEach((c, i) => {
        messages.push({ role: "assistant", content: i === 0 ? [...others, c] : [c] }, { role: "user", content: [results[i]] });
      });
    }
  }
  throw new Error("demasiados pasos");
}

// One site check, sequential vs parallel tool execution.
async function timing() {
  const reps = Number(values.reps);
  for (const exec of ["sequential", "parallel"] as Exec[]) {
    for (let r = 0; r < reps; r++) {
      const t = now();
      const s = await turn([{ role: "user", content: ask(SITES[0]) }], exec, "joined");
      console.log(
        `${exec.padEnd(10)} #${r + 1}: total ${secs(now() - t)} s = modelo ${secs(s.modelMs)} s + herramientas ${secs(s.toolMs)} s · llamadas por respuesta ${JSON.stringify(s.callsPerResponse)}`,
      );
    }
  }
  const seq = Object.values(LATENCY_MS).reduce((a, b) => a + b, 0);
  console.log(`Herramientas en teoría: secuencial ${secs(seq)} s (suma) · paralelo ${secs(Math.max(...Object.values(LATENCY_MS)))} s (la más lenta) · gasto $${spent.toFixed(3)}`);
}

// The permit service fails: the other two results still reach Claude.
async function error() {
  const s = await turn([{ role: "user", content: ask(SITES[0]) }], "parallel", "joined", true);
  console.log(`llamadas por respuesta ${JSON.stringify(s.callsPerResponse)} · herramientas ${secs(s.toolMs)} s\nRespuesta: ${s.answer}\ngasto $${spent.toFixed(3)}`);
}

// Four site checks in one conversation, per result mode: do parallel calls drop after split results?
// split-user is left out: probe shows the API merges consecutive user messages (same token count as joined).
async function split() {
  for (const mode of ["joined", "split-history"] as Results[]) {
    const messages: Anthropic.MessageParam[] = [];
    const perTurn: string[] = [];
    try {
      for (const s of SITES) {
        messages.push({ role: "user", content: ask(s) });
        const st = await turn(messages, "parallel", mode);
        perTurn.push(JSON.stringify(st.callsPerResponse));
      }
      console.log(`${mode.padEnd(14)} llamadas por respuesta, turno a turno: ${perTurn.join(" ")} · gasto acumulado $${spent.toFixed(3)}`);
    } catch (e) {
      if (!(e instanceof Anthropic.BadRequestError)) throw e;
      console.log(`${mode.padEnd(14)} ${perTurn.join(" ")} → 400 en el turno ${perTurn.length + 1}: ${e.message.replace(/^400 /, "").slice(0, 220)}`);
    }
  }
}

// Free: what the API says about missing results and split result messages (countTokens validates the conversation).
async function probe() {
  const toolUse = (id: string, name: string, input: object): Anthropic.ToolUseBlockParam => ({ type: "tool_use", id, name, input });
  const assistant: Anthropic.MessageParam = {
    role: "assistant",
    content: [
      toolUse("toolu_01", "get_project_status", { job_number: "MEG-2026-0142" }),
      toolUse("toolu_02", "get_site_weather", { site: "Riverside" }),
      toolUse("toolu_03", "get_permit_state", { permit_id: "P-88213" }),
    ],
  };
  const res = (id: string): Anthropic.ToolResultBlockParam => ({ type: "tool_result", tool_use_id: id, content: "ok" });
  const first: Anthropic.MessageParam = { role: "user", content: ask(SITES[0]) };
  const variants: [string, Anthropic.MessageParam[]][] = [
    ["3 resultados en un mensaje", [first, assistant, { role: "user", content: [res("toolu_01"), res("toolu_02"), res("toolu_03")] }]],
    ["solo el primer resultado (bucle de una llamada)", [first, assistant, { role: "user", content: [res("toolu_01")] }]],
    ["3 resultados en 3 mensajes user seguidos", [first, assistant, ...["toolu_01", "toolu_02", "toolu_03"].map((id) => ({ role: "user" as const, content: [res(id)] }))]],
    ["texto antes de los resultados", [first, assistant, { role: "user", content: [{ type: "text", text: "Aquí van:" }, res("toolu_01"), res("toolu_02"), res("toolu_03")] }]],
  ];
  for (const [label, messages] of variants) {
    try {
      const r = await client.messages.countTokens({ model: MODEL, system: SYSTEM, tools: TOOLS, messages });
      console.log(`${label.padEnd(48)} → aceptado (${r.input_tokens} tokens)`);
    } catch (e) {
      if (!(e instanceof Anthropic.BadRequestError)) throw e;
      console.log(`${label.padEnd(48)} → 400: ${e.message.replace(/^400 /, "").slice(0, 200)}`);
    }
  }
}

// Free, no API: Promise.all without try/catch loses the good results when one tool throws.
async function crash() {
  const h = makeHandlers({ failPermits: true });
  const inputs = { get_project_status: { job_number: "MEG-2026-0142" }, get_site_weather: { site: "Riverside" }, get_permit_state: { permit_id: "P-88213" } };
  try {
    await Promise.all(Object.entries(inputs).map(([name, input]) => h[name](input)));
  } catch (e) {
    console.log(`Sin try/catch: Promise.all lanza "${(e as Error).message.slice(0, 40)}…" y se pierden los 2 resultados buenos.`);
  }
  const calls = Object.entries(inputs).map(([name, input], i) => ({ type: "tool_use", id: `toolu_0${i + 1}`, name, input }) as Anthropic.ToolUseBlock);
  const results = await Promise.all(calls.map((c) => runTool(c, h)));
  for (const r of results) console.log(`Con runTool: ${r.tool_use_id} is_error=${r.is_error ?? false} → ${String(r.content).slice(0, 70)}`);
}

const PAID: Record<string, () => Promise<void>> = { timing, error, split };
const FREE: Record<string, () => Promise<void>> = { probe, crash };
const command = positionals[0] ?? "probe";
if (command in FREE) await FREE[command]();
else if (command in PAID) await (values.run ? PAID[command]() : Promise.resolve(console.log("Comando de pago: agrega --run.")));
else assert.fail(`comando desconocido: ${command}`);
