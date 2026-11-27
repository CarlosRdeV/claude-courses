import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

const weatherTool: Anthropic.Tool = {
  name: "get_weather",
  description: "Get the current weather for a city.",
  input_schema: {
    type: "object",
    properties: { city: { type: "string", description: "City name" } },
    required: ["city"],
  },
};

const PROMPT =
  "Plan a road trip out of San Francisco with two stops, weighing weather and drive time.";

const MODELS = [
  "claude-haiku-5-5",
  "claude-sonnet-5",
  "claude-sonnet-5-5",
  "claude-opus-5",
  "claude-opus-5-5",
];

function summarize(response: Anthropic.Message) {
  let thinkingChars = 0;
  let thinkingText = "";
  const toolCalls: string[] = [];
  for (const block of response.content) {
    if (block.type === "thinking") {
      thinkingChars += block.thinking.length;
      thinkingText += block.thinking;
    } else if (block.type === "tool_use") {
      toolCalls.push(`${block.name}(${JSON.stringify(block.input)})`);
    }
  }
  return { thinkingChars, thinkingText, toolCalls };
}

// ---------- A) The course request on each model ----------
console.log("\n######## A) Petición del curso: adaptive + summarized + effort high ########");
for (const model of MODELS) {
  const response = await client.messages.create({
    model,
    max_tokens: 16000,
    thinking: { type: "adaptive", display: "summarized" },
    output_config: { effort: "high" },
    tools: [weatherTool],
    messages: [{ role: "user", content: PROMPT }],
  });
  const { thinkingChars, thinkingText, toolCalls } = summarize(response);
  console.log(`\n=== ${model}`);
  console.log(`stop_reason=${response.stop_reason} | output_tokens=${response.usage.output_tokens} | thinking chars=${thinkingChars}`);
  console.log(`tools pedidas: ${toolCalls.join(", ") || "(ninguna)"}`);
  console.log(`resumen del pensamiento: ${thinkingText.slice(0, 400).replace(/\s+/g, " ")}${thinkingText.length > 400 ? "..." : ""}`);
}

// ---------- B) Default display (no "display" field) ----------
console.log("\n######## B) Sin display: ¿se ve el pensamiento? ########");
for (const model of MODELS) {
  const response = await client.messages.create({
    model,
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    messages: [{ role: "user", content: "Is 1001 prime? One line." }],
  });
  const blocks = response.content.filter((b) => b.type === "thinking").length;
  const { thinkingChars } = summarize(response);
  console.log(`${model.padEnd(18)} thinking blocks=${blocks} | texto visible=${thinkingChars} chars | output_tokens=${response.usage.output_tokens}`);
}

// ---------- C) Can thinking be turned off? ----------
console.log("\n######## C) thinking: disabled (effort high) ########");
for (const model of MODELS) {
  try {
    await client.messages.create({
      model,
      max_tokens: 256,
      thinking: { type: "disabled" },
      output_config: { effort: "high" },
      messages: [{ role: "user", content: "Say hi." }],
    });
    console.log(`${model.padEnd(18)} ✅ aceptado`);
  } catch (err) {
    if (err instanceof Anthropic.BadRequestError) {
      console.log(`${model.padEnd(18)} ❌ 400: ${err.message.slice(0, 140)}`);
    } else throw err;
  }
}

// ---------- D) Effort sweep on one model ----------
console.log("\n######## D) Barrido de effort en claude-opus-5-5 ########");
for (const effort of ["low", "medium", "high"] as const) {
  const start = performance.now();
  const response = await client.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    thinking: { type: "adaptive", display: "summarized" },
    output_config: { effort },
    tools: [weatherTool],
    messages: [{ role: "user", content: PROMPT }],
  });
  const { thinkingChars, toolCalls } = summarize(response);
  console.log(
    `effort=${effort.padEnd(6)} output_tokens=${String(response.usage.output_tokens).padEnd(5)} thinking chars=${String(thinkingChars).padEnd(5)} ${((performance.now() - start) / 1000).toFixed(1)}s | tools: ${toolCalls.length}`,
  );
}
