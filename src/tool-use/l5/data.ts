// Deterministic pump-station CSVs with a known answer: station 7 exceeds 600 L/s in April and May 2025.
import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = "out/tool-use/l5/csv";
export const YEAR = 2025;

// Design capacity per station (L/s). Station 7 is the course's 600 L/s.
export const CAPACITY = [450, 520, 700, 380, 820, 610, 600, 900, 480, 750, 560, 660];

type Spike = { station: number; start: string; values: number[] };
// Planted events. Station 3 touches its capacity exactly (not "exceeded").
const SPIKES: Spike[] = [
  { station: 7, start: "2025-04-14T13:00", values: [588, 604, 617, 631, 622, 609, 593] },
  { station: 7, start: "2025-05-22T16:00", values: [596, 605, 618, 611, 598] },
  { station: 3, start: "2025-08-09T11:00", values: [688, 697, 700, 699, 690] },
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export const fileName = (station: number) => `station_${String(station).padStart(2, "0")}.csv`;

function hours() {
  const out: Date[] = [];
  for (let t = Date.UTC(YEAR, 0, 1); t < Date.UTC(YEAR + 1, 0, 1); t += 3600_000) out.push(new Date(t));
  return out;
}

const stamp = (d: Date) => d.toISOString().slice(0, 16);

export function generate() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const hs = hours();
  for (let st = 1; st <= 12; st++) {
    const cap = CAPACITY[st - 1];
    const rand = rng(1000 + st);
    const spikes = new Map<string, number>();
    for (const sp of SPIKES.filter((s) => s.station === st)) {
      const t0 = Date.parse(`${sp.start}:00Z`);
      sp.values.forEach((v, i) => spikes.set(stamp(new Date(t0 + i * 3600_000)), v));
    }
    const rows = ["timestamp,flow_lps,design_capacity_lps"];
    for (const d of hs) {
      const day = (d.getUTCHours() - 6) / 24;
      const season = (d.getTime() - Date.UTC(YEAR, 0, 1)) / (365 * 86400_000);
      let flow = cap * (0.55 + 0.12 * Math.sin(2 * Math.PI * day) + 0.08 * Math.sin(2 * Math.PI * (season - 0.1)) + 0.05 * (rand() - 0.5));
      flow = Math.min(flow, cap * 0.93); // ordinary days stay below capacity
      const key = stamp(d);
      if (spikes.has(key)) flow = spikes.get(key)!;
      // A few missing readings, as in real telemetry.
      const val = rand() < 0.002 ? "" : flow.toFixed(1);
      rows.push(`${key},${val},${cap}`);
    }
    fs.writeFileSync(path.join(DATA_DIR, fileName(st)), rows.join("\n") + "\n");
  }
}

export type Episode = { station: number; capacity: number; start: string; end: string; peak: number; hours: number };

// Ground truth from the files themselves: runs of consecutive hours with flow > capacity.
export function groundTruth(): Episode[] {
  const out: Episode[] = [];
  for (let st = 1; st <= 12; st++) {
    const lines = fs.readFileSync(path.join(DATA_DIR, fileName(st)), "utf8").trim().split("\n").slice(1);
    let cur: Episode | null = null;
    for (const line of lines) {
      const [ts, f, c] = line.split(",");
      const flow = f === "" ? NaN : Number(f);
      if (flow > Number(c)) {
        cur ??= { station: st, capacity: Number(c), start: ts, end: ts, peak: flow, hours: 0 };
        cur.end = ts;
        cur.peak = Math.max(cur.peak, flow);
        cur.hours++;
      } else if (cur) {
        out.push(cur);
        cur = null;
      }
    }
    if (cur) out.push(cur);
  }
  return out;
}
