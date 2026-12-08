import type { Extraction } from "./cases.ts";

const STOPWORDS = new Set(
  "a al con de del el en la las lo los no o para por que se sin su un una y".split(" ").filter((w) => w !== "no" && w !== "sin"),
);

const words = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/).filter((w) => w && !STOPWORDS.has(w));

// Word-overlap F1: tolerates small wording changes and penalizes extra text.
export function similarity(a: string, b: string): number {
  const left = words(a);
  const right = words(b);
  const remaining = [...right];
  let hits = 0;
  for (const w of left) {
    const i = remaining.indexOf(w);
    if (i >= 0) {
      hits++;
      remaining.splice(i, 1);
    }
  }
  return left.length + right.length === 0 ? 1 : (2 * hits) / (left.length + right.length);
}

export const RISK_THRESHOLD = 0.7;

export function grade(actual: Extraction | null, expected: Extraction) {
  const project_id = actual?.project_id === expected.project_id;
  const schedule_status = actual?.schedule_status === expected.schedule_status;
  const main_risk =
    actual !== null &&
    (expected.main_risk === null || actual.main_risk === null
      ? actual.main_risk === expected.main_risk
      : similarity(actual.main_risk, expected.main_risk) >= RISK_THRESHOLD);
  // A task is completed only when all three fields are right.
  return { project_id, schedule_status, main_risk, pass: project_id && schedule_status && main_risk };
}
