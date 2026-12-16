import type { Case, Expected } from "./cases.ts";
import type { Field } from "./toolsets.ts";

const P = (id: string, ...fields: Field[]): Expected => ({ kind: "project", id, fields });
const permit = (id: string): Expected => ({ kind: "permit", id });
const bill = (id: string): Expected => ({ kind: "billing", id });

// Harder job-number formats. Today is 2026-12-15: no year means 2026; "el año pasado" means 2025.
export const TRICKY_CASES: Case[] = [
  { id: "t01", q: "¿Quién lleva el trabajo 142?", expect: [P("MEG-2026-0142", "lead")] },
  { id: "t02", q: "¿En qué fase va el 25-0417?", expect: [P("MEG-2025-0417", "phase")] },
  { id: "t03", q: "meg 2026 88: ¿cuándo vence?", expect: [P("MEG-2026-0088", "deadline")] },
  { id: "t04", q: "¿Cuántas horas lleva MEG2026/0142?", expect: [P("MEG-2026-0142", "hours")] },
  { id: "t05", q: "El 0142 de 2024, ¿quién es el cliente?", expect: [P("MEG-2024-0142", "client")] },
  { id: "t06", q: "¿Ya aprobaron los permisos del 391 del año pasado?", expect: [permit("MEG-2025-0391")] },
  { id: "t07", q: "Saldo pendiente del job 2024/233", expect: [bill("MEG-2024-0233")] },
  { id: "t08", q: "¿Dónde es la obra del proyecto 26-88?", expect: [P("MEG-2026-0088", "site")] },
  { id: "t09", q: "Para el meg-2025-417: líder y horas", expect: [P("MEG-2025-0417", "lead", "hours")] },
  { id: "t10", q: "¿Va a tiempo el Meg 2026-142?", expect: [P("MEG-2026-0142", "status")] },
  { id: "t11", q: "Compara las fechas límite del 142 y del 88.", expect: [P("MEG-2026-0142", "deadline"), P("MEG-2026-0088", "deadline")] },
  { id: "t12", q: "¿Quién lidera el 0233 de hace dos años?", expect: [P("MEG-2024-0233", "lead")] },
  { id: "t13", q: "Facturado a la fecha en MEG 2025 0391", expect: [bill("MEG-2025-0391")] },
  { id: "t14", q: "¿Fase y estado del #0142?", expect: [P("MEG-2026-0142", "phase", "status")] },
  { id: "t15", q: "MEG-26-0142: ¿cliente?", expect: [P("MEG-2026-0142", "client")] },
  { id: "t16", q: "¿Cuántas horas lleva el 417 de 2025 y ya se aprobó su permiso?", expect: [P("MEG-2025-0417", "hours"), permit("MEG-2025-0417")] },
  { id: "t17", q: "¿En qué ciudad y para qué cliente es el 2025-391?", expect: [P("MEG-2025-0391", "site", "client")] },
  { id: "t18", q: "Necesito solo el líder del proyecto 88.", expect: [P("MEG-2026-0088", "lead")] },
  { id: "t19", q: "¿Cuándo se emitió la última factura del 142?", expect: [bill("MEG-2026-0142")] },
  { id: "t20", q: "¿Cuál es el estado de MEG-2026-0142 y MEG-2026-88?", expect: [P("MEG-2026-0142", "status"), P("MEG-2026-0088", "status")] },
];
