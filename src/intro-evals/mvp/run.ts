import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { PROMPT_VERSIONS, VerdictSchema, extractionSchema, type PromptVersion } from "./config.ts";
import {
  BUDGET_USD, type Run, agreement, answersFile, check, compare, controlItems, createSheet, estimate, extractionJobs, freeTextItems, pilotItems, pilotReport, report, runAll, savedVerdicts, toJobs, verdictsFile,
} from "./lib.ts";
import { collectBatches, submitBatch } from "./batch.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    prompt: { type: "string", default: "v1" },
    rep: { type: "string", default: "1" },
    reps: { type: "string" },
    run: { type: "boolean", default: false },
    kind: { type: "string", default: "extract" },
    // Lower the command's cap, e.g. to share one budget across several commands.
    budget: { type: "string" },
  },
});
const command = positionals[0] ?? "check";
const prompt = values.prompt as PromptVersion;
assert.ok(PROMPT_VERSIONS.includes(prompt), `unknown prompt: ${prompt}`);
const rep = Number(values.rep);
assert.ok(Number.isInteger(rep) && rep >= 1, `invalid --rep: ${values.rep}`);
const current: Run = { prompt, rep };
const cap = (defaultCap: number) => {
  if (values.budget === undefined) return defaultCap;
  const budget = Number(values.budget);
  assert.ok(budget >= 0 && budget <= defaultCap, `--budget must be between 0 and ${defaultCap}`);
  return budget;
};

// Paid commands do nothing without --run.
const PAID: Record<string, () => Promise<void>> = {
  extract: () => runAll(answersFile(prompt), extractionSchema(prompt), extractionJobs(current), cap(BUDGET_USD.extract)),
  pilot: async () => {
    await runAll(verdictsFile("v1"), VerdictSchema, toJobs([...pilotItems(), ...controlItems()]), cap(BUDGET_USD.pilot), savedVerdicts());
    pilotReport();
  },
  judge: async () => {
    await runAll(verdictsFile(prompt), VerdictSchema, toJobs(freeTextItems(current)), cap(BUDGET_USD.judge), savedVerdicts());
    report(prompt);
  },
};
const FREE: Record<string, () => void | Promise<void>> = {
  check: () => {}, // check() always runs below.
  // --reps=v2:1,v2:2,v1:2 estimates several runs at once; by default, the --prompt/--rep run.
  estimate: () =>
    estimate(
      values.reps
        ? values.reps.split(",").map((s) => {
            const [p, r] = s.split(":");
            assert.ok(PROMPT_VERSIONS.includes(p as PromptVersion) && Number(r) >= 1, `invalid --reps item: ${s}`);
            return { prompt: p as PromptVersion, rep: Number(r) };
          })
        : [current],
    ),
  report: () => {
    if (prompt === "v1") pilotReport();
    report(prompt);
  },
  compare,
  // Without --run it only checks the worst-case cost (free); with --run it sends the batch.
  batch: () => {
    assert.ok(values.kind === "extract" || values.kind === "judge", `--kind must be extract or judge`);
    return submitBatch(values.kind, current, cap(BUDGET_USD.batch), values.run);
  },
  collect: collectBatches,
  sheet: createSheet,
  agreement,
};

assert.ok(Object.hasOwn(PAID, command) || Object.hasOwn(FREE, command), `unknown command: ${command}`);
if (values.budget !== undefined) {
  assert.ok(Object.hasOwn(BUDGET_USD, command), `--budget only applies to paid commands`);
  cap(BUDGET_USD[command as keyof typeof BUDGET_USD]);
}
check();
if (Object.hasOwn(FREE, command)) await FREE[command]();
else if (values.run) await PAID[command]();
else console.log(`"${command}" cuesta dinero y no se ejecutó. Agrega --run para ejecutarlo.`);
