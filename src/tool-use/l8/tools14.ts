// Lesson 8: Meridian's second agent — 14 project-operations tools (~3.3K tokens of definitions).
import type Anthropic from "@anthropic-ai/sdk";

type Tool = Anthropic.Beta.BetaTool;
const str = (description: string) => ({ type: "string", description });
const projectId = str("Meridian project ID, format MEG-YYYY-NNNN (e.g. MEG-2026-0142).");
const employeeId = str("Employee ID, format E-NNNN.");
const month = str("Calendar month, format YYYY-MM.");

export const TOOLS14: Tool[] = [
  {
    name: "get_project",
    description: "Returns a project's master record as JSON: {project_id, name, client, discipline, status: 'proposal'|'active'|'on_hold'|'closed', " +
      "project_manager, start_date, planned_end_date, contract_value_cad, fee_type: 'fixed'|'time_and_materials'|'cost_plus'}. " +
      "Use it before any other project tool when you only have a name or a partial ID: it also accepts a fuzzy name and returns up to 5 matches with a score. " +
      "Closed projects are included; check status before reporting anything as current.",
    input_schema: { type: "object", properties: { project_id: projectId, name_query: str("Free-text name search, used when project_id is unknown.") } },
  },
  {
    name: "list_projects",
    description: "Lists projects that match the filters, newest first, 50 per page. Returns JSON {projects: [{project_id, name, client, status, project_manager}], next_page: str|null}. " +
      "Filters combine with AND. Leave a filter out to not filter on it. Use next_page to continue; stop as soon as you have what you need, because each page is a separate call.",
    input_schema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["proposal", "active", "on_hold", "closed"] },
        client: str("Exact client name."), project_manager: employeeId,
        discipline: { type: "string", enum: ["civil", "structural", "mechanical", "electrical", "geotechnical", "multidisciplinary"] },
        page: str("Opaque token from a previous next_page."),
      },
    },
  },
  {
    name: "get_project_budget",
    description: "Returns the budget position of a project as of a date as JSON: {project_id, as_of, budget_hours, actual_hours, budget_cost_cad, actual_cost_cad, " +
      "earned_value_cad, cpi: float (earned/actual cost), spi: float (earned/planned value), estimate_at_completion_cad, variance_at_completion_cad}. " +
      "CPI or SPI below 0.9 means the project is materially over cost or behind schedule. Figures are in Canadian dollars and include approved change orders only.",
    input_schema: { type: "object", properties: { project_id: projectId, as_of: str("Date YYYY-MM-DD; defaults to today.") }, required: ["project_id"] },
  },
  {
    name: "list_change_orders",
    description: "Lists change orders on a project. Returns a JSON array [{co_number, title, status: 'draft'|'submitted'|'approved'|'rejected', amount_cad, hours_delta, " +
      "submitted_date, decided_date|null, requested_by}]. Amounts are positive for added scope and negative for credits. Only approved change orders affect get_project_budget.",
    input_schema: { type: "object", properties: { project_id: projectId, status: { type: "string", enum: ["draft", "submitted", "approved", "rejected"] } }, required: ["project_id"] },
  },
  {
    name: "get_employee",
    description: "Returns an employee's record as JSON: {employee_id, name, title, discipline, office: 'Toronto'|'Ottawa'|'Calgary'|'Vancouver', manager_id, " +
      "billing_rate_cad, licences: [{body, number, expires}], start_date}. Licence numbers are professional engineering registrations (e.g. PEO). " +
      "Accepts a name instead of an ID and returns up to 5 matches when the name is ambiguous.",
    input_schema: { type: "object", properties: { employee_id: employeeId, name_query: str("Free-text name search.") } },
  },
  {
    name: "get_employee_hours",
    description: "Returns one engineer's hours for a month as JSON: {employee_id, name, month, available_hours, billable_hours, utilization: float 0-1, " +
      "by_project: [{project_id, hours}]}. Available hours exclude statutory holidays and approved leave. Utilization is billable/available, rounded to 3 decimals.",
    input_schema: { type: "object", properties: { employee_id: employeeId, month }, required: ["employee_id", "month"] },
  },
  {
    name: "get_project_hours",
    description: "Returns hours booked to a project in a date range as JSON: {project_id, from, to, total_hours, by_employee: [{employee_id, name, hours, cost_cad}], " +
      "by_phase: [{phase, hours}]}. Phases follow Meridian's WBS: 'study', 'preliminary', 'detailed', 'tender', 'construction_admin'. " +
      "Unapproved timesheets are excluded unless include_pending is true.",
    input_schema: {
      type: "object",
      properties: { project_id: projectId, from: str("Start date YYYY-MM-DD."), to: str("End date YYYY-MM-DD."), include_pending: { type: "boolean" } },
      required: ["project_id", "from", "to"],
    },
  },
  {
    name: "list_drawings",
    description: "Lists drawings in a project's drawing register as JSON [{sheet_number, title, discipline, revision, status: 'WIP'|'IFR'|'IFT'|'IFC'|'superseded', " +
      "issued_date|null, checked_by|null}]. IFR = issued for review, IFT = issued for tender, IFC = issued for construction. " +
      "Superseded sheets are hidden unless include_superseded is true.",
    input_schema: {
      type: "object",
      properties: { project_id: projectId, discipline: str("Discipline code: C, S, M, E or G."), include_superseded: { type: "boolean" } },
      required: ["project_id"],
    },
  },
  {
    name: "get_rfi",
    description: "Returns requests for information (RFIs) on a project as JSON [{rfi_number, subject, raised_by, raised_date, due_date, status: 'open'|'answered'|'closed', " +
      "days_open, answer|null, linked_sheets: [str]}]. An RFI is overdue when status is 'open' and today is past due_date. Filter by status or by a single rfi_number.",
    input_schema: {
      type: "object",
      properties: { project_id: projectId, status: { type: "string", enum: ["open", "answered", "closed"] }, rfi_number: str("RFI number, e.g. RFI-031.") },
      required: ["project_id"],
    },
  },
  {
    name: "get_submittal_log",
    description: "Returns the contractor submittal log for a project as JSON [{submittal_number, spec_section, description, received_date, reviewer, " +
      "action: 'pending'|'reviewed_no_exceptions'|'make_corrections'|'revise_resubmit'|'rejected', returned_date|null, turnaround_days|null}]. " +
      "Spec sections use MasterFormat numbering (e.g. 03 30 00 Cast-in-Place Concrete). Contractual turnaround is 10 business days.",
    input_schema: { type: "object", properties: { project_id: projectId, action: str("Filter by action value."), spec_section: str("MasterFormat section, e.g. '05 12 00'.") }, required: ["project_id"] },
  },
  {
    name: "list_invoices",
    description: "Lists invoices issued to the client for a project as JSON [{invoice_number, period, amount_cad, tax_cad, issued_date, due_date, " +
      "status: 'draft'|'issued'|'paid'|'overdue'|'disputed', paid_date|null}]. Amounts exclude HST; tax_cad holds it separately. Overdue means past due_date and unpaid.",
    input_schema: { type: "object", properties: { project_id: projectId, status: { type: "string", enum: ["draft", "issued", "paid", "overdue", "disputed"] } }, required: ["project_id"] },
  },
  {
    name: "get_resource_forecast",
    description: "Returns the staffing forecast for the next N weeks as JSON {weeks: [{week_start, by_discipline: [{discipline, capacity_hours, booked_hours, " +
      "tentative_hours}]}]}. booked_hours are confirmed allocations; tentative_hours come from proposals weighted by win probability. " +
      "Over-allocation is booked + tentative above capacity. Filter by office or discipline to narrow it.",
    input_schema: {
      type: "object",
      properties: { weeks: { type: "integer", minimum: 1, maximum: 26 }, office: str("Office name."), discipline: str("Discipline name.") },
      required: ["weeks"],
    },
  },
  {
    name: "search_documents",
    description: "Full-text search over Meridian's document management system: reports, calculations, specifications, meeting minutes and correspondence. " +
      "Returns JSON [{doc_id, project_id, title, doc_type, date, author, snippet}] ranked by relevance, at most 10 results. " +
      "Use quotes for exact phrases. Search results are excerpts; the snippet may not contain the full context, so say so when you rely on one.",
    input_schema: {
      type: "object",
      properties: {
        query: str("Search terms."), project_id: projectId,
        doc_type: { type: "string", enum: ["report", "calculation", "specification", "minutes", "correspondence", "drawing_transmittal"] },
        from: str("Earliest date YYYY-MM-DD."),
      },
      required: ["query"],
    },
  },
  {
    name: "create_task",
    description: "Creates a follow-up task in Meridian's project tracker and returns {task_id, url}. This writes data: only call it when the user explicitly asks " +
      "you to create or assign a task, never as a side effect of answering a question. Due dates in the past are rejected.",
    input_schema: {
      type: "object",
      properties: {
        project_id: projectId, title: str("Short imperative title."), assignee: employeeId,
        due_date: str("YYYY-MM-DD."), priority: { type: "string", enum: ["low", "normal", "high"] }, notes: str("Optional context."),
      },
      required: ["project_id", "title", "assignee", "due_date"],
    },
  },
];

export const QUESTIONS8 = [
  "¿Cuál es el CPI del proyecto MEG-2026-0142 hoy?",
  "¿Qué RFIs siguen abiertas en MEG-2026-0142?",
  "¿Cuántas horas cargó E-1022 en junio de 2026?",
  "Lista los proyectos activos de disciplina estructural.",
  "¿Hay facturas vencidas en MEG-2025-0311?",
  "¿Qué planos de MEG-2026-0118 están emitidos para construcción?",
  "¿Cuál es el pronóstico de capacidad de Ottawa para las próximas 4 semanas?",
  "Busca las minutas que mencionan 'pile load test' en MEG-2026-0097.",
];
