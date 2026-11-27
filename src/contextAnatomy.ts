import Anthropic from "@anthropic-ai/sdk";

// Free: countTokens shows what each piece of context weighs, without calling the model.
const client = new Anthropic();
const MODEL = "claude-opus-5-5";

const SYSTEM = "Eres un revisor de código senior. Responde en español, conciso, con severidad por hallazgo.";
const TOOLS: Anthropic.Tool[] = [
  {
    name: "get_weather",
    description: "Get the current weather for a city.",
    input_schema: { type: "object", properties: { city: { type: "string" } }, required: ["city"] },
  },
  {
    name: "get_forecast",
    description: "Get a multi-day weather forecast for a city.",
    input_schema: {
      type: "object",
      properties: { city: { type: "string" }, days: { type: "integer", minimum: 1, maximum: 7 } },
      required: ["city", "days"],
    },
  },
];
const Q: Anthropic.MessageParam = { role: "user", content: "¿Qué clima hace en Lima?" };
const HISTORY: Anthropic.MessageParam[] = [
  Q,
  { role: "assistant", content: [{ type: "tool_use", id: "toolu_1", name: "get_weather", input: { city: "Lima" } }] },
  { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: '{"temp_c":19,"condition":"nublado"}' }] },
  { role: "assistant", content: "En Lima está nublado, 19 °C." },
  { role: "user", content: "¿Y mañana?" },
];

async function count(label: string, params: Omit<Anthropic.MessageCountTokensParams, "model">) {
  const { input_tokens } = await client.messages.countTokens({ model: MODEL, ...params });
  console.log(`${label.padEnd(42)} ${String(input_tokens).padStart(6)} tokens`);
  return input_tokens;
}

const base = await count("1) Solo el mensaje", { messages: [Q] });
const sys = await count("2) + system prompt", { system: SYSTEM, messages: [Q] });
const tools = await count("3) + 2 herramientas", { system: SYSTEM, tools: TOOLS, messages: [Q] });
const ws = await count("4) + web_search (servidor)", {
  system: SYSTEM,
  tools: [...TOOLS, { type: "web_search_20260209", name: "web_search" }],
  messages: [Q],
});
const hist = await count("5) 2 herramientas + historial de 5 turnos", { system: SYSTEM, tools: TOOLS, messages: HISTORY });

console.log(`\nSystem prompt: +${sys - base} | 2 tools: +${tools - sys} | web_search: +${ws - tools} | historial: +${hist - tools}`);
console.log("Todo esto se reenvía (y se cobra) en CADA request, se use o no.");
