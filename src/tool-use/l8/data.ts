// Lesson 8 data: Meridian's 40 engineers and their June 2026 timesheets (deterministic).
// Planted: 7 engineers below 70% utilization, one exactly at 70.0% (trap: not "below").

export const MONTH = "2026-06";
const FIRST = ["Ana", "Bruno", "Carla", "Diego", "Elena", "Fernando", "Gabriela", "Hugo", "Irene", "Javier",
  "Karen", "Luis", "Marta", "Nicolás", "Olivia", "Pablo", "Quinn", "Rosa", "Sergio", "Tania"];
const LAST = ["Alvarez", "Brennan", "Castillo", "Dubois", "Evans", "Fischer", "García", "Huang", "Ibarra", "Jensen",
  "Kowalski", "López", "Martin", "Nguyen", "Okafor", "Patel", "Quintero", "Roy", "Singh", "Tremblay"];
const DISCIPLINES = ["civil", "structural", "mechanical", "electrical", "geotechnical"];
const PROJECTS = ["MEG-2026-0142", "MEG-2026-0118", "MEG-2026-0097", "MEG-2025-0311", "MEG-2026-0156", "MEG-2026-0133"];
const NON_BILLABLE = ["INT-ADMIN", "INT-TRAINING", "INT-BD"];

// Weekdays of June 2026 (no holidays modeled): 22 days × 8 h = 176 h available.
export const WORKDAYS = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 5, i + 1)))
  .filter((d) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6)
  .map((d) => d.toISOString().slice(0, 10));
export const AVAILABLE = WORKDAYS.length * 8;

// Billable hours per engineer (index = employee number - 1). Quarter-hour granularity.
// 0.699 → E-1009 (just below), 0.70028 → E-1027 (rounds to 0.700: trap).
const BELOW: Record<number, number> = { 4: 98.5, 9: 123.0, 13: 81.25, 18: 110.0, 22: 64.5, 31: 117.75, 36: 92.0 };
const TRAP = 27;

export interface Employee { employee_id: string; name: string; discipline: string }
export interface Entry { date: string; project: string; hours: number; billable: boolean }
export interface Timesheet extends Employee {
  month: string; available_hours: number; billable_hours: number; utilization: number; entries: Entry[];
}

const id = (n: number) => `E-${1000 + n}`;
const rand = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

export function employees(): Employee[] {
  return Array.from({ length: 40 }, (_, i) => ({
    employee_id: id(i + 1),
    name: `${FIRST[(i * 7) % 20]} ${LAST[(i * 3 + 5 + Math.floor(i / 20) * 11) % 20]}`,
    discipline: DISCIPLINES[i % 5]!,
  }));
}

function billableTarget(n: number, r: () => number): number {
  if (n in BELOW) return BELOW[n]!;
  if (n === TRAP) return 123.25;
  return Math.round((0.72 + r() * 0.22) * AVAILABLE * 4) / 4; // 72%–94%
}

export function timesheet(employeeId: string): Timesheet | undefined {
  const emp = employees().find((e) => e.employee_id === employeeId);
  if (!emp) return undefined;
  const n = Number(employeeId.slice(2)) - 1000;
  const r = rand(n * 9973);
  const target = billableTarget(n, r);
  // Spread billable quarters across days (max 8 h/day), round-robin from a random start.
  const quarters = Array<number>(WORKDAYS.length).fill(0);
  let left = Math.round(target * 4), d = Math.floor(r() * WORKDAYS.length);
  while (left > 0) {
    if (quarters[d]! < 32) { quarters[d]!++; left--; }
    d = (d + 1 + Math.floor(r() * 3)) % WORKDAYS.length;
  }
  const main = PROJECTS[n % PROJECTS.length]!, side = PROJECTS[(n * 5 + 1) % PROJECTS.length]!;
  const entries: Entry[] = [];
  WORKDAYS.forEach((date, i) => {
    const bill = quarters[i]! / 4;
    if (bill > 0) {
      const split = bill >= 4 && r() < 0.35 ? Math.round(bill * r() * 2) / 4 : 0; // part to a second project
      entries.push({ date, project: main, hours: bill - split, billable: true });
      if (split > 0) entries.push({ date, project: side, hours: split, billable: true });
    }
    if (bill < 8) entries.push({ date, project: NON_BILLABLE[Math.floor(r() * 3)]!, hours: 8 - bill, billable: false });
  });
  const billable_hours = entries.filter((e) => e.billable).reduce((s, e) => s + e.hours, 0);
  return {
    ...emp, month: MONTH, available_hours: AVAILABLE, billable_hours,
    utilization: Math.round((billable_hours / AVAILABLE) * 1000) / 1000, entries,
  };
}

export function groundTruth() {
  return employees().map((e) => timesheet(e.employee_id)!).filter((t) => t.utilization < 0.7)
    .sort((a, b) => a.utilization - b.utilization);
}
export const trapEmployee = () => timesheet(id(TRAP))!;
