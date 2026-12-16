import type Anthropic from "@anthropic-ai/sdk";

// What each implementation really returns. Claude never sees this: only the definitions below.
export const LITE_RETURNS = {
  get_project_info: ["phase", "status", "site", "client"],
  get_project_lead: ["lead"],
  get_project_hours: ["hours"],
  get_project_deadline: ["deadline"],
} as const;

export const FIELDS = ["phase", "status", "lead", "hours", "deadline", "site", "client"] as const;
export type Field = (typeof FIELDS)[number];
export type Kind = "project" | "permit" | "billing";

const idParam = { type: "string", description: "Project ID." };

// Six one-line tools; four of them overlap on project facts.
const lite: Anthropic.Tool[] = [
  { name: "get_project_info", description: "Get info about a project.", input_schema: { type: "object", properties: { project_id: idParam }, required: ["project_id"] } },
  { name: "get_project_lead", description: "Get the project lead.", input_schema: { type: "object", properties: { project_id: idParam }, required: ["project_id"] } },
  { name: "get_project_hours", description: "Get project hours.", input_schema: { type: "object", properties: { project_id: idParam }, required: ["project_id"] } },
  { name: "get_project_deadline", description: "Get the project deadline.", input_schema: { type: "object", properties: { project_id: idParam }, required: ["project_id"] } },
  { name: "get_permits", description: "Get permit info.", input_schema: { type: "object", properties: { project_id: idParam }, required: ["project_id"] } },
  { name: "get_billing", description: "Get billing info.", input_schema: { type: "object", properties: { project_id: idParam }, required: ["project_id"] } },
];

const fullId = {
  type: "string",
  description: "Full Meridian job number in the format MEG-YYYY-NNNN, e.g. MEG-2026-0142.",
};

const lookup: Anthropic.Tool = {
  name: "lookup_project_status",
  description:
    "Returns current facts about a single Meridian project: phase, schedule status, project lead, hours budgeted and consumed, " +
    "deadline, site city, and client. Use this only when the user asks about a specific project by name or job number; if only a " +
    "partial number is given (e.g. 'the 0142 job'), normalize it to the full MEG-YYYY-NNNN format before calling. Pass the fields " +
    "parameter to fetch just the fields the question needs instead of the whole record. This tool does not return permit or " +
    "invoicing information. Use get_permit_status or get_billing_summary for those.",
  input_schema: {
    type: "object",
    properties: {
      project_id: fullId,
      fields: {
        type: "array",
        items: { type: "string", enum: [...FIELDS] },
        description: "Which fields to return. Omit to return everything.",
      },
    },
    required: ["project_id"],
  },
  input_examples: [
    { project_id: "MEG-2026-0142", fields: ["phase", "status"] },
    { project_id: "MEG-2025-0417", fields: ["lead", "hours"] },
    { project_id: "MEG-2024-0233" },
  ],
};

const permits: Anthropic.Tool = {
  name: "get_permit_status",
  description:
    "Returns the building and site permits filed for one Meridian project: permit type, issuing authority, filing date, and " +
    "current approval state (pending, approved, rejected, expired). Use it when the user asks whether a project's permits are " +
    "approved, pending or missing. Normalize partial job numbers to MEG-YYYY-NNNN before calling. It does not return schedule, " +
    "staffing or invoicing data; use lookup_project_status or get_billing_summary for those.",
  input_schema: { type: "object", properties: { project_id: fullId }, required: ["project_id"] },
  input_examples: [{ project_id: "MEG-2026-0142" }],
};

const billing: Anthropic.Tool = {
  name: "get_billing_summary",
  description:
    "Returns the invoicing summary for one Meridian project: amount invoiced to date, amount paid, outstanding balance, and the " +
    "date of the last invoice. Use it for questions about invoices, payments or what a client owes on a project. Normalize " +
    "partial job numbers to MEG-YYYY-NNNN before calling. It does not return hours worked (use lookup_project_status) or " +
    "permit data (use get_permit_status).",
  input_schema: { type: "object", properties: { project_id: fullId }, required: ["project_id"] },
  input_examples: [{ project_id: "MEG-2025-0417" }],
};

const withoutExamples = (t: Anthropic.Tool): Anthropic.Tool => {
  const { input_examples: _, ...rest } = t;
  return rest;
};

// 2x2 experiment: format stated (or not) x input_examples (or not). "bare" variants drop every format hint.
const stripFormat = (t: Anthropic.Tool): Anthropic.Tool => {
  const schema = t.input_schema as { properties: Record<string, object> };
  return {
    ...t,
    description: t
      .description!.replace(" if only a partial number is given (e.g. 'the 0142 job'), normalize it to the full MEG-YYYY-NNNN format before calling.", "")
      .replace(" Normalize partial job numbers to MEG-YYYY-NNNN before calling.", "")
      .replace("by name or job number;", "by name or job number."),
    input_schema: { ...t.input_schema, properties: { ...schema.properties, project_id: idParam } },
  };
};
const bareWithExamples = [lookup, permits, billing].map(stripFormat);

export const TOOLSETS = {
  lite,
  full: [lookup, permits, billing],
  // Same as full minus input_examples: isolates what the examples add.
  "full-noex": [lookup, permits, billing].map(withoutExamples),
  "ex-only": bareWithExamples,
  bare: bareWithExamples.map(withoutExamples),
} satisfies Record<string, Anthropic.Tool[]>;
export type SetName = keyof typeof TOOLSETS;

// Which kind of data each tool returns, for grading.
export const KIND_OF: Record<string, Kind> = {
  get_project_info: "project",
  get_project_lead: "project",
  get_project_hours: "project",
  get_project_deadline: "project",
  get_permits: "permit",
  get_billing: "billing",
  lookup_project_status: "project",
  get_permit_status: "permit",
  get_billing_summary: "billing",
};
