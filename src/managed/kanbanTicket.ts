import Anthropic, { toFile } from "@anthropic-ai/sdk";
import { createReadStream, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Runtime (EVERY ticket): one session = one isolated container working one ticket.
const client = new Anthropic();
const { environment_id, agent_id, agent_version } = JSON.parse(readFileSync(".managed-agent.json", "utf8"));

const BUDGET_CENTS = "100"; // hard cap: $1.00 per session
const MAX_ITERATIONS = 2; // grader cycles (course demo would use more)

// Rubric checkable by reading the HTML (no Lighthouse/Chrome needed).
const RUBRIC = `# Rúbrica - rendimiento de carga (verificable leyendo el HTML)
- Existe /mnt/session/outputs/index.html con la versión optimizada.
- Ningún <script> dentro de <head> bloquea el render: todos tienen \`defer\` o \`async\`.
- Hay CSS crítico inline en un <style> dentro de <head>.
- Las hojas de estilo externas se cargan sin bloquear el render (p. ej. preload + onload, o media="print" + onload) con fallback en <noscript>.
- Todas las <img> fuera de la primera pantalla (las de .grid y .gallery) tienen loading="lazy".
- La imagen del hero NO tiene loading="lazy" y tiene fetchpriority="high".
- Todas las <img> tienen atributos width y height.
- El texto visible y los alt son idénticos al original.
- Existe /mnt/session/outputs/CHANGES.md con una lista de cada cambio y por qué mejora el rendimiento.
`;

async function uploadSite() {
  const resources: Anthropic.Beta.Sessions.BetaManagedAgentsFileResourceParams[] = [];
  for (const name of readdirSync("site")) {
    const file = await client.beta.files.upload({ file: await toFile(createReadStream(join("site", name)), name) });
    resources.push({ type: "file", file_id: file.id, mount_path: `/workspace/site/${name}` });
  }
  return resources;
}

function cents(amount?: { amount: string } | null) {
  return amount ? `$${(Number(amount.amount) / 100).toFixed(2)}` : "n/d";
}

const ticket = process.argv[2] ?? "Optimizar el rendimiento de carga del sitio";
const resources = await uploadSite();

const session = await client.beta.sessions.create({
  agent: { type: "agent", id: agent_id, version: agent_version },
  environment_id,
  title: `Ticket: ${ticket}`,
  resources,
  budget: { type: "limit", max_list_cost: { amount: BUDGET_CENTS, currency: "USD" } },
});
console.log(`Sesión ${session.id} creada (tope ${cents({ amount: BUDGET_CENTS })})`);
console.log(`Console: https://platform.claude.com/workspaces/default/sessions/${session.id}\n`);

// Stream-first: open the stream, then kick off with the outcome (no user.message needed).
const stream = await client.beta.sessions.events.stream(session.id);
await client.beta.sessions.events.send(session.id, {
  events: [
    {
      type: "user.define_outcome",
      // Mounted files land under /mnt/session/uploads/<mount_path> and are read-only.
      description:
        `${ticket}. El sitio (solo lectura) está en /mnt/session/uploads/workspace/site. ` +
        "Las imágenes no están incluidas: usa width=800 height=600 como dimensiones.",
      rubric: { type: "text", content: RUBRIC },
      max_iterations: MAX_ITERATIONS,
    },
  ],
});

const t0 = Date.now();
const elapsed = () => `${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s`;

loop: for await (const event of stream) {
  switch (event.type) {
    case "agent.message":
      for (const b of event.content) if (b.type === "text") console.log(`${elapsed()} 💬 ${b.text.replace(/\s+/g, " ").slice(0, 200)}`);
      break;
    case "agent.tool_use":
      console.log(`${elapsed()} 🔧 ${event.name} ${JSON.stringify(event.input).replace(/\s+/g, " ").slice(0, 140)}`);
      break;
    case "span.outcome_evaluation_start":
      console.log(`${elapsed()} 🧑‍⚖️ Evaluador revisando iteración ${event.iteration}...`);
      break;
    case "span.outcome_evaluation_end":
      console.log(`${elapsed()} 🧑‍⚖️ Resultado iteración ${event.iteration}: ${event.result}\n      ${event.explanation.replace(/\s+/g, " ").slice(0, 500)}`);
      break;
    case "session.usage":
      console.log(`${elapsed()} 💵 Costo acumulado: ${cents(event.usage.list_cost)}`);
      break;
    case "session.error":
      console.log(`${elapsed()} ❌ ${JSON.stringify(event).slice(0, 300)}`);
      break;
    case "session.status_idle":
      console.log(`${elapsed()} ⏸️  idle: ${event.stop_reason.type}`);
      if (event.stop_reason.type !== "requires_action") break loop;
      break;
    case "session.status_terminated":
      console.log(`${elapsed()} ⏹️  terminated`);
      break loop;
  }
}

// Final cost + deliverables.
const final = await client.beta.sessions.retrieve(session.id);
const u = final.usage;
console.log(`\nCosto total: ${cents(u?.list_cost)} | activo ${u?.active_seconds ?? "?"}s | in=${u?.input_tokens} out=${u?.output_tokens} cache_read=${u?.cache_read_input_tokens}`);

const outDir = join("out", session.id);
mkdirSync(outDir, { recursive: true });
for (let attempt = 0; attempt < 3; attempt++) {
  const files = await client.beta.files.list({ scope_id: session.id, betas: ["managed-agents-2026-04-01"] });
  if (files.data.length) {
    for (const f of files.data) {
      if (f.downloadable === false) continue; // our own uploads are listed too, but can't be downloaded
      const resp = await client.beta.files.download(f.id);
      writeFileSync(join(outDir, f.filename), Buffer.from(await resp.arrayBuffer()));
      console.log(`📄 ${join(outDir, f.filename)} (${f.size_bytes} bytes)`);
    }
    break;
  }
  await new Promise((r) => setTimeout(r, 2000)); // outputs index with a short lag
}
