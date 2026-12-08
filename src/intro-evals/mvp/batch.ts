// Full-suite runs through the Message Batches API: nobody waits for them, so they cost half.
import { VerdictSchema, extractionSchema, type PromptVersion } from "./config.ts";
import {
  ROOT, answersFile, caseIdOf, client, costOf, extractionJobs, freeTextItems, load, modelOf, parseOutput,
  requestHash, save, savedVerdicts, toJobs, verdictsFile, type Request, type Run, type Saved,
} from "./lib.ts";

const BATCHES = `${ROOT}/batches.json`;
const BATCH_PRICE = 0.5; // Batch rates are half of standard, on input and output.
// Upper bounds for the pre-submit check (measured maxima were ~400 and ~230).
const MAX_OUTPUT = { extract: 600, judge: 300 };
const CUSTOM_ID = /^[a-zA-Z0-9_-]{1,64}$/;

type Kind = "extract" | "judge";

interface BatchRecord {
  id: string;
  kind: Kind;
  prompt: PromptVersion;
  rep: number;
  file: string;
  submittedAt: string;
  jobs: Record<string, { key: string; hash: string; model: string }>;
  collected: boolean;
}

// "r001_claude-haiku-5-5": the case and the model, as in the course. One batch per run, so it is unique.
const customId = (key: string) => `${caseIdOf(key)}_${modelOf(key)}`;
const fileFor = (kind: Kind, prompt: PromptVersion) => (kind === "extract" ? answersFile(prompt) : verdictsFile(prompt));
const schemaFor = (kind: Kind, prompt: PromptVersion) => (kind === "extract" ? extractionSchema(prompt) : VerdictSchema);

export async function submitBatch(kind: Kind, run: Run, budget: number, send: boolean) {
  const records = load<BatchRecord>(BATCHES);
  const pending = records.find((r) => !r.collected && r.kind === kind && r.prompt === run.prompt && r.rep === run.rep);
  if (pending) throw new Error(`Batch ${pending.id} is still pending: run "collect" first`);

  const file = fileFor(kind, run.prompt);
  const rows = load<Saved<unknown>>(file);
  const done = new Map(rows.map((r) => [r.key, r]));
  const jobs = (kind === "extract" ? extractionJobs(run) : toJobs(freeTextItems(run)))
    .map((j) => ({ ...j, hash: requestHash(j.request) }));
  for (const { key, hash } of jobs) {
    if (done.has(key) && done.get(key)!.hash !== hash) {
      throw new Error(`${key}: the request changed since it was saved. Add a new prompt or judge version.`);
    }
  }
  let todo = jobs.filter((j) => !done.has(j.key));

  // Identical judge requests reuse a saved verdict instead of being sent again.
  if (kind === "judge") {
    const reuse = savedVerdicts();
    const copies = todo.filter((j) => reuse.has(j.hash));
    if (send) {
      for (const j of copies) rows.push({ ...reuse.get(j.hash)!, key: j.key, cost: 0, billed: 0, reusedFrom: reuse.get(j.hash)!.key });
      if (copies.length) save(file, rows);
    }
    console.log(`Veredictos reutilizados: ${copies.length}`);
    todo = todo.filter((j) => !reuse.has(j.hash));
  }
  if (!todo.length) return console.log("Nada que enviar: todo está guardado.");

  const ids = todo.map((j) => customId(j.key));
  for (const id of ids) if (!CUSTOM_ID.test(id)) throw new Error(`invalid custom_id: ${id}`);
  if (new Set(ids).size !== ids.length) throw new Error("custom_id values must be unique within a batch");

  // A batch cannot be stopped halfway, so the worst case must fit the budget before sending it.
  const counts = await Promise.all(todo.map((j) => client.messages.countTokens(j.request)));
  const maxCost = BATCH_PRICE * todo.reduce(
    (s, j, i) => s + costOf(j.request.model, { input_tokens: counts[i].input_tokens, output_tokens: MAX_OUTPUT[kind] }), 0);
  console.log(`Batch ${kind} ${run.prompt} #${run.rep}: ${todo.length} solicitudes, costo máximo $${maxCost.toFixed(3)} (tarifa batch)`);
  if (maxCost > budget) throw new Error(`Maximum cost $${maxCost.toFixed(3)} exceeds the budget of $${budget}`);
  if (!send) return console.log(`No se envió. Agrega --run para enviarlo.`);

  const batch = await client.messages.batches.create({
    requests: todo.map((j, i) => ({
      custom_id: ids[i],
      // Thinking counts toward max_tokens: a small value can stop a request before any text.
      params: { ...(j.request as Request), max_tokens: 16000 },
    })),
  });
  records.push({
    id: batch.id, kind, prompt: run.prompt, rep: run.rep, file, submittedAt: new Date().toISOString(),
    jobs: Object.fromEntries(todo.map((j, i) => [ids[i], { key: j.key, hash: j.hash, model: j.request.model }])),
    collected: false,
  });
  save(BATCHES, records);
  console.log(`Enviado: ${batch.id}. Recoge los resultados con "collect" (normalmente en menos de 1 hora; expira a las 24 h).`);
}

// Free: checks pending batches and saves the results of the ones that ended.
export async function collectBatches() {
  const records = load<BatchRecord>(BATCHES);
  const pending = records.filter((r) => !r.collected);
  if (!pending.length) return console.log("No hay batches pendientes.");
  for (const record of pending) {
    const batch = await client.messages.batches.retrieve(record.id);
    // Read request_counts before grading: it shows when a run came back incomplete.
    console.log(`${record.id} (${record.kind} ${record.prompt} #${record.rep}): ${batch.processing_status}`, batch.request_counts);
    if (batch.processing_status !== "ended") continue;

    const rows = load<Saved<unknown>>(record.file);
    const saved = new Set(rows.map((r) => r.key));
    const schema = schemaFor(record.kind, record.prompt);
    let billed = 0;
    const missing: string[] = [];
    // Results come back in any order: match them by custom_id.
    for await (const result of await client.messages.batches.results(record.id)) {
      const job = record.jobs[result.custom_id];
      if (!job) throw new Error(`unexpected custom_id: ${result.custom_id}`);
      if (result.result.type !== "succeeded") {
        // Errored, canceled and expired requests are not billed and have no answer: they stay pending.
        missing.push(`${result.custom_id}: ${result.result.type}`);
        continue;
      }
      if (saved.has(job.key)) continue;
      const message = result.result.message;
      const cost = costOf(job.model, message.usage);
      billed += cost * BATCH_PRICE;
      rows.push({
        key: job.key, hash: job.hash, output: parseOutput(message, schema), stopReason: message.stop_reason,
        usage: message.usage, cost, billed: cost * BATCH_PRICE, batchId: record.id,
      });
    }
    save(record.file, rows);
    record.collected = true;
    save(BATCHES, records);
    console.log(`Guardado en ${record.file}. Cobrado: $${billed.toFixed(4)} (a tarifa estándar: $${(billed / BATCH_PRICE).toFixed(4)})`);
    if (missing.length) console.log(`Sin respuesta (vuelve a enviar el batch para completarlas):\n- ${missing.join("\n- ")}`);
  }
}
