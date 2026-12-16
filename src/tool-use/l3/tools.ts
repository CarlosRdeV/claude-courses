import type Anthropic from "@anthropic-ai/sdk";

// Three independent read-only lookups. Each one mostly waits on another system (simulated with sleep).
export const LATENCY_MS = { get_project_status: 3000, get_site_weather: 4000, get_permit_state: 2500 };

const obj = (props: Record<string, object>) => ({
  type: "object" as const,
  properties: props,
  required: Object.keys(props),
  additionalProperties: false,
});

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "get_project_status",
    description:
      "Returns the current phase, schedule status and project lead of one Meridian project. Use it to check whether a project is " +
      "active and on schedule. It does not return weather or permit data.",
    input_schema: obj({ job_number: { type: "string", pattern: "^MEG-\\d{4}-\\d{4}$", description: "Full job number, e.g. MEG-2026-0142." } }),
    strict: true,
  },
  {
    name: "get_site_weather",
    description:
      "Returns tomorrow's forecast for a Meridian job site: conditions, wind and rain probability. Use it to decide whether field " +
      "work is safe. It does not return project or permit data.",
    input_schema: obj({ site: { type: "string", description: "Site name, e.g. Riverside." } }),
    strict: true,
  },
  {
    name: "get_permit_state",
    description:
      "Returns the approval state of one building permit: approved, pending, rejected or expired, with its expiry date. Use it to " +
      "check whether field work is allowed. It does not return project or weather data.",
    input_schema: obj({ permit_id: { type: "string", pattern: "^P-\\d{5}$", description: "Permit ID, e.g. P-88213." } }),
    strict: true,
  },
];

export const SITES = [
  { job: "MEG-2026-0142", site: "Riverside", permit: "P-88213" },
  { job: "MEG-2025-0417", site: "Elm Street", permit: "P-77102" },
  { job: "MEG-2026-0088", site: "Northgate", permit: "P-90455" },
  { job: "MEG-2024-0233", site: "Harbor Point", permit: "P-61890" },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class ToolFailure extends Error {}

// Handlers return strings, like the course. failPermits simulates the permit service being down.
export function makeHandlers(opts: { failPermits?: boolean } = {}): Record<string, (input: Record<string, string>) => Promise<string>> {
  return {
    async get_project_status({ job_number }) {
      await sleep(LATENCY_MS.get_project_status);
      return JSON.stringify({ job_number, phase: "construction", schedule: "on track", lead: "A. Ortega" });
    },
    async get_site_weather({ site }) {
      await sleep(LATENCY_MS.get_site_weather);
      return JSON.stringify({ site, tomorrow: "light rain", wind_kmh: 18, rain_probability: 0.4 });
    },
    async get_permit_state({ permit_id }) {
      await sleep(LATENCY_MS.get_permit_state);
      if (opts.failPermits) throw new ToolFailure("permit service timed out after 2.5 s (503); retry in a minute or report the permit as unverified");
      return JSON.stringify({ permit_id, state: "approved", expires: "2027-03-31" });
    },
  };
}
