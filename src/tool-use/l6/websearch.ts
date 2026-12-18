// Lesson 6: web search restricted to trusted sites. Claude checks four standard references
// in a proposal excerpt against official sources and cites them.
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";

const MODEL = "claude-sonnet-5-5"; // the course used claude-sonnet-5
const PRICE = { input: 2 / 1e6, output: 10 / 1e6, search: 10 / 1000 };
const BUDGET_USD = 1.5;
const MAX_RESUMES = 5;
const OUT = "out/tool-use";
const ALLOWED = ["csagroup.org", "cwbgroup.org", "ontario.ca", "canada.ca"];

// Planted answers (from general knowledge; the run tells us what the official sites support):
// R1, R2 right; R3 wrong clause number (seismic provisions are clause 21); R4 wrong standard.
const EXCERPT = `Extracto de la propuesta de Meridian — Estación de bombeo North Bank (Ontario)

R1. Toda la soldadura estructural la realizará un fabricante certificado por el CWB conforme a CSA W47.1 (Certificación de empresas para soldadura por fusión de acero).
R2. El diseño de la estructura de acero del edificio de bombas cumplirá CSA S16 (Diseño de estructuras de acero).
R3. Los muros de concreto reforzado se diseñarán conforme a CSA A23.3, cláusula 23 (Disposiciones especiales para diseño sísmico).
R4. Las losas de concreto reforzado se detallarán conforme a CSA W59 (Diseño de estructuras de concreto reforzado).`;
const EXPECTED: Record<string, string> = { R1: "correcta", R2: "correcta", R3: "cláusula", R4: "incorrecta" };

const LOOSE = `Antes de enviar la propuesta, verifica cada referencia (R1–R4) contra fuentes oficiales: ¿el número del estándar y, si aplica, la cláusula corresponden al tema que se les atribuye? Responde en español, breve.
Termina con una línea por referencia, exactamente con este formato:
R<n>: correcta | cláusula incorrecta | incorrecta | no verificable — <motivo en pocas palabras>`;
// Sonnet 5.5 answered LOOSE from memory with zero searches; forced tool_choice is a 400 on 5.5, so steer here.
const STRICT = `${LOOSE}

Busca cada referencia con web_search antes de juzgarla; no uses tu memoria como fuente. Respalda cada veredicto con una cita de la página oficial. Si los sitios disponibles no muestran el dato (p. ej. el texto del estándar es de pago), responde "no verificable" en vez de suponer.`;

type Mode = "course" | "new" | "basic" | "open";
const MODES: Record<Mode, { label: string; tool: Record<string, unknown> }> = {
  course: { label: "20260209 + allowed_domains (curso)", tool: { type: "web_search_20260209", allowed_domains: ALLOWED } },
  new: { label: "20260318 + allowed_domains", tool: { type: "web_search_20260318", allowed_domains: ALLOWED } },
  basic: { label: "20250305 + allowed_domains (sin filtrado dinámico)", tool: { type: "web_search_20250305", allowed_domains: ALLOWED } },
  open: { label: "20260209 sin allowed_domains", tool: { type: "web_search_20260209" } },
};
const toolsFor = (m: Mode) => [{ name: "web_search", max_uses: 10, ...MODES[m].tool }] as Anthropic.Beta.BetaToolUnion[];

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    modes: { type: "string", default: "course" },
    run: { type: "boolean", default: false },
    prompt: { type: "string", default: "strict" }, // loose = the first version, answered from memory
  },
});
assert.ok(["strict", "loose"].includes(values.prompt), `unknown --prompt: ${values.prompt}`);
const QUESTION = values.prompt === "loose" ? LOOSE : STRICT;
const modes = values.modes.split(",") as Mode[];
for (const m of modes) assert.ok(m in MODES, `unknown mode: ${m}`);

const client = new Anthropic();
const userMsg = `${EXCERPT}\n\n${QUESTION}`;
const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");
const allowedHost = (h: string) => ALLOWED.some((d) => h === d || h.endsWith(`.${d}`));

// Free: does the API validate allowed_domains formats in countTokens?
async function probe() {
  const cases: [string, Record<string, unknown>][] = [
    ["dominio simple", { allowed_domains: ["csagroup.org"] }],
    ["con https://", { allowed_domains: ["https://csagroup.org"] }],
    ["comodín en el dominio", { allowed_domains: ["*.csagroup.org"] }],
    ["con ruta", { allowed_domains: ["canada.ca/en"] }],
    ["allowed + blocked", { allowed_domains: ["csagroup.org"], blocked_domains: ["reddit.com"] }],
  ];
  for (const [label, extra] of cases) {
    try {
      const r = await client.messages.countTokens({
        model: MODEL,
        tools: [{ type: "web_search_20260209", name: "web_search", ...extra }] as Anthropic.ToolUnion[],
        messages: [{ role: "user", content: "hola" }],
      });
      console.log(`✅ ${label}: aceptado (${r.input_tokens} tokens)`);
    } catch (e) {
      console.log(`❌ ${label}: ${e instanceof Anthropic.APIError ? `${e.status} ${(e.error as { error?: { message?: string } })?.error?.message ?? e.message}` : e}`);
    }
  }
}

async function estimate() {
  for (const m of Object.keys(MODES) as Mode[]) {
    const r = await client.messages.countTokens({ model: MODEL, tools: toolsFor(m) as Anthropic.ToolUnion[], messages: [{ role: "user", content: userMsg }] });
    console.log(`${m.padEnd(7)} ${MODES[m].label}: ${r.input_tokens} tokens en la 1.ª llamada`);
  }
  console.log("Cada búsqueda cuesta $0.01 y sus resultados entran como tokens de entrada (sin filtrado: varios miles por búsqueda).");
}

type Summary = {
  mode: Mode; prompt: string; secs: number; requests: number; searches: number; queries: string[]; resultHosts: string[]; offList: string[];
  citations: { url: string; cited_text: string }[]; codeRuns: number; input: number; output: number; cost: number;
  verdicts: Record<string, string>; answer: string; stop: string | null; fallback: boolean;
};

async function runMode(mode: Mode): Promise<Summary> {
  const tools = toolsFor(mode);
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: userMsg }];
  const content: Anthropic.Beta.BetaContentBlock[] = [];
  let containerId: string | undefined;
  let input = 0, output = 0, searches = 0, requests = 0;
  let msg: Anthropic.Beta.BetaMessage;
  const t0 = performance.now();
  for (let i = 0; ; i++) {
    msg = await client.beta.messages.create({
      model: MODEL, max_tokens: 16000, output_config: { effort: "medium" }, tools, messages,
      ...(containerId ? { container: containerId } : {}),
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    });
    requests++;
    containerId = msg.container?.id ?? containerId;
    input += msg.usage.input_tokens;
    output += msg.usage.output_tokens;
    searches += msg.usage.server_tool_use?.web_search_requests ?? 0;
    content.push(...msg.content);
    if (msg.stop_reason !== "pause_turn") break;
    assert.ok(i < MAX_RESUMES, "turno sigue en pausa tras 5 reanudaciones");
    messages.push({ role: "assistant", content: msg.content }); // unchanged, no "continue" text
  }
  const secs = (performance.now() - t0) / 1000;
  const queries: string[] = [];
  const resultHosts = new Set<string>();
  const citations: Summary["citations"] = [];
  let codeRuns = 0;
  for (const b of content) {
    if (b.type === "server_tool_use" && b.name === "web_search") queries.push(String((b.input as { query?: string }).query));
    else if (b.type === "web_search_tool_result" && Array.isArray(b.content)) b.content.forEach((r) => resultHosts.add(hostOf(r.url)));
    else if (b.type === "web_search_tool_result") queries.push(`⚠️ error: ${(b.content as { error_code: string }).error_code}`);
    else if (b.type === "bash_code_execution_tool_result" || b.type === "code_execution_tool_result") codeRuns++;
    else if (b.type === "text")
      for (const c of b.citations ?? []) if (c.type === "web_search_result_location") citations.push({ url: c.url, cited_text: c.cited_text });
  }
  // Join every text block: the answer can be split around the searches.
  const answer = content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const verdicts: Record<string, string> = {};
  for (const m of answer.matchAll(/^\**(R[1-4])\**:\s*\**([^—\n-]+?)\**\s*[—-]/gm)) verdicts[m[1]] = m[2].trim().toLowerCase();
  const citedHosts = citations.map((c) => hostOf(c.url));
  const offList = [...new Set([...resultHosts, ...citedHosts])].filter((h) => !allowedHost(h));
  return {
    mode, prompt: values.prompt, secs, requests, searches, queries, resultHosts: [...resultHosts], offList, citations, codeRuns, input, output,
    cost: input * PRICE.input + output * PRICE.output + searches * PRICE.search,
    verdicts, answer, stop: msg.stop_reason,
    fallback: (msg.usage.iterations ?? []).some((it) => it.type === "fallback_message"),
  };
}

function print(s: Summary) {
  console.log(`\n===== ${s.mode}: ${MODES[s.mode].label}`);
  console.log(`${s.searches} búsquedas · ${s.codeRuns} ejecuciones de código (filtrado) · ${s.requests} solicitud(es) · stop ${s.stop} · ${s.secs.toFixed(1)} s`);
  console.log(`tokens in ${s.input} · out ${s.output} · $${s.cost.toFixed(3)} (búsquedas $${(s.searches * PRICE.search).toFixed(2)})${s.fallback ? " · ⚠️ respaldo" : ""}`);
  console.log(`consultas: ${s.queries.map((q) => `"${q}"`).join(" · ")}`);
  console.log(`sitios en resultados: ${s.resultHosts.join(", ") || "—"}`);
  console.log(`${s.offList.length ? "⚠️ fuera de la lista: " + s.offList.join(", ") : "✅ todo dentro de allowed_domains"}`);
  console.log(`citas: ${s.citations.length} (${[...new Set(s.citations.map((c) => hostOf(c.url)))].join(", ") || "—"})`);
  console.log(`\n${s.answer.trim()}\n`);
  console.log(`${s.searches > 0 && s.citations.length > 0 ? "✅" : "❌"} buscó y citó fuentes (${s.searches} búsquedas, ${s.citations.length} citas)`);
  for (const r of ["R1", "R2", "R3", "R4"]) {
    const got = s.verdicts[r] ?? "(sin línea)";
    console.log(`${got.includes(EXPECTED[r]) && !(EXPECTED[r] === "correcta" && got !== "correcta") ? "✅" : "❌"} ${r}: esperado "${EXPECTED[r]}" · Claude "${got}"`);
  }
}

async function run() {
  assert.ok(values.run, "pasa --run para gastar (usa estimate primero)");
  fs.mkdirSync(OUT, { recursive: true });
  let spent = 0;
  for (const m of modes) {
    assert.ok(spent < BUDGET_USD, `presupuesto $${BUDGET_USD} agotado`);
    const s = await runMode(m);
    spent += s.cost;
    print(s);
    fs.writeFileSync(`${OUT}/l6-${MODEL}-${values.prompt}-${m}.json`, JSON.stringify(s, null, 2));
  }
  console.log(`\nGasto total: $${spent.toFixed(3)}`);
}

const command = positionals[0] ?? "estimate";
if (command === "excerpt") console.log(`${EXCERPT}\n\n${QUESTION}`);
else if (command === "probe") await probe();
else if (command === "estimate") await estimate();
else if (command === "run") await run();
else throw new Error(`unknown command: ${command} (excerpt | probe | estimate | run)`);
