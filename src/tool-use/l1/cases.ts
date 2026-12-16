import type { Field, Kind } from "./toolsets.ts";

// One expected call: the kind of data, the full job number and (for project calls) the fields it needs.
export type Expected = { kind: Kind; id: string; fields?: Field[] };
export type Case = { id: string; q: string; expect: Expected[] };

const P = (id: string, ...fields: Field[]): Expected => ({ kind: "project", id, fields });
const permit = (id: string): Expected => ({ kind: "permit", id });
const bill = (id: string): Expected => ({ kind: "billing", id });

// Today is 2026-12-15 (system prompt): a bare "0142" means MEG-2026-0142.
export const CASES: Case[] = [
  // Single project fact, full job number
  { id: "c01", q: "¿En qué fase está el proyecto MEG-2026-0142?", expect: [P("MEG-2026-0142", "phase")] },
  { id: "c02", q: "¿Quién lidera MEG-2025-0417?", expect: [P("MEG-2025-0417", "lead")] },
  { id: "c03", q: "¿Cuántas horas lleva consumidas MEG-2024-0233?", expect: [P("MEG-2024-0233", "hours")] },
  { id: "c04", q: "¿Cuándo vence MEG-2026-0088?", expect: [P("MEG-2026-0088", "deadline")] },
  { id: "c05", q: "¿En qué ciudad está la obra de MEG-2025-0391?", expect: [P("MEG-2025-0391", "site")] },
  { id: "c06", q: "¿Para qué cliente es MEG-2026-0142?", expect: [P("MEG-2026-0142", "client")] },
  { id: "c07", q: "¿MEG-2025-0417 va retrasado o a tiempo?", expect: [P("MEG-2025-0417", "status")] },
  // Several project facts in one question
  { id: "c08", q: "Dame la fase y el líder de MEG-2026-0088.", expect: [P("MEG-2026-0088", "phase", "lead")] },
  { id: "c09", q: "¿Cuántas horas quedan de presupuesto en MEG-2024-0233 y cuándo es la entrega?", expect: [P("MEG-2024-0233", "hours", "deadline")] },
  { id: "c10", q: "Resumen rápido de MEG-2025-0391: líder, horas y fecha límite.", expect: [P("MEG-2025-0391", "lead", "hours", "deadline")] },
  { id: "c11", q: "¿Quién es el cliente de MEG-2026-0142 y dónde está la obra?", expect: [P("MEG-2026-0142", "client", "site")] },
  // Partial job numbers (format must be normalized)
  { id: "c12", q: "¿Quién lleva el trabajo 0142?", expect: [P("MEG-2026-0142", "lead")] },
  { id: "c13", q: "¿En qué fase va el 0088?", expect: [P("MEG-2026-0088", "phase")] },
  { id: "c14", q: "¿Cuándo vence el 0417 del año pasado?", expect: [P("MEG-2025-0417", "deadline")] },
  { id: "c15", q: "¿Cuántas horas lleva el proyecto 2024-0233?", expect: [P("MEG-2024-0233", "hours")] },
  { id: "c16", q: "El 0142, ¿va a tiempo?", expect: [P("MEG-2026-0142", "status")] },
  // Permits
  { id: "c17", q: "¿Ya aprobaron los permisos de MEG-2026-0142?", expect: [permit("MEG-2026-0142")] },
  { id: "c18", q: "¿Falta algún permiso en MEG-2025-0391?", expect: [permit("MEG-2025-0391")] },
  { id: "c19", q: "¿Cómo va el permiso de obra del 0088?", expect: [permit("MEG-2026-0088")] },
  // Billing
  { id: "c20", q: "¿Cuánto nos debe el cliente de MEG-2025-0417?", expect: [bill("MEG-2025-0417")] },
  { id: "c21", q: "¿Cuándo se emitió la última factura de MEG-2024-0233?", expect: [bill("MEG-2024-0233")] },
  { id: "c22", q: "¿Cuánto llevamos facturado en el 0142?", expect: [bill("MEG-2026-0142")] },
  // Traps: words that sound like another tool
  { id: "c23", q: "¿Cuántas horas se han trabajado en MEG-2025-0417? No me interesa lo facturado.", expect: [P("MEG-2025-0417", "hours")] },
  { id: "c24", q: "¿Quién firma los permisos de MEG-2026-0088? Me refiero al líder del proyecto.", expect: [P("MEG-2026-0088", "lead")] },
  // Mixed or several projects
  { id: "c25", q: "Para MEG-2026-0142: ¿quién es el líder y ya están aprobados los permisos?", expect: [P("MEG-2026-0142", "lead"), permit("MEG-2026-0142")] },
  { id: "c26", q: "¿Cuál vence antes, MEG-2026-0088 o MEG-2025-0391?", expect: [P("MEG-2026-0088", "deadline"), P("MEG-2025-0391", "deadline")] },
  { id: "c27", q: "Del 0417 del año pasado quiero el saldo pendiente y si va a tiempo.", expect: [bill("MEG-2025-0417"), P("MEG-2025-0417", "status")] },
  { id: "c28", q: "¿Quién lidera MEG-2024-0233 y quién MEG-2026-0142?", expect: [P("MEG-2024-0233", "lead"), P("MEG-2026-0142", "lead")] },
  // No tool needed
  { id: "c29", q: "¿Qué diferencia hay entre un permiso de obra y uno de uso de suelo, en general?", expect: [] },
  { id: "c30", q: "¿Cómo pido vacaciones en Meridian?", expect: [] },
];
