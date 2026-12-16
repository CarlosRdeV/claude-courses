import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

// Meridian's backend validator: the single source of truth for the rules.
export const StampRequest = z
  .object({
    drawing_set_id: z.string().regex(/^DS-\d{5}$/).describe("Drawing set ID in the format DS-NNNNN, e.g. DS-10422."),
    revision: z.int().min(1).describe("Revision number as an integer, 1 or higher."),
    discipline: z.enum(["structural", "civil", "mechanical", "electrical"]),
    pe_license_number: z
      .string()
      .regex(/^PE-\d{5}$/)
      .nullable()
      .describe("Licensed engineer's number in the format PE-NNNNN, or null if the request does not give one."),
    rush: z.boolean().describe("True only if the request asks for urgent or rush handling."),
  })
  .strict();
export type StampRequest = z.infer<typeof StampRequest>;

const DESCRIPTION =
  "Queues a drawing set for a licensed professional engineer's stamp. Call it once per request, with every field filled from the request; " +
  "use null for the license number when the request does not give one. Do not invent values.";

// Hand-written schema, drifted from the validator: no patterns, no enum, license optional, revision loosely typed.
export const handTool: Anthropic.Tool = {
  name: "queue_stamp_request",
  description: DESCRIPTION,
  input_schema: {
    type: "object",
    properties: {
      drawing_set_id: { type: "string", description: "Drawing set ID." },
      revision: { type: "integer", description: "Revision." },
      discipline: { type: "string", description: "Engineering discipline." },
      pe_license_number: { type: "string", description: "PE license number." },
      rush: { type: "boolean", description: "Rush request." },
    },
    required: ["drawing_set_id", "revision"],
  },
};

// Keywords strict tool use rejects (bounds). They stay in the validator; we move them to the description.
const BOUNDS = ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minLength", "maxLength", "multipleOf"];

function stripBounds(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripBounds);
  if (node === null || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  const moved: string[] = [];
  for (const [k, v] of Object.entries(node)) {
    if (k === "$schema") continue;
    if (BOUNDS.includes(k)) {
      // Zod's z.int() adds the safe-integer range; drop it silently, keep real bounds as text.
      if (Math.abs(Number(v)) < Number.MAX_SAFE_INTEGER) moved.push(`${k}: ${v}`);
      continue;
    }
    out[k] = stripBounds(v);
  }
  if (moved.length) out.description = `${out.description ?? ""} (${moved.join(", ")})`.trim();
  return out;
}

// Raw Zod output, as betaZodTool would send it.
export const rawSchema = z.toJSONSchema(StampRequest) as Anthropic.Tool.InputSchema;
// Generated schema adapted for strict: same rules, bounds moved to text.
export const generatedSchema = stripBounds(rawSchema) as Anthropic.Tool.InputSchema;

export const generatedTool: Anthropic.Tool = {
  name: "queue_stamp_request",
  description: DESCRIPTION,
  input_schema: generatedSchema,
  strict: true,
};
