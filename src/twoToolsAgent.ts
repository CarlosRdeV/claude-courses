import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

const tools: Anthropic.Tool[] = [
  {
    name: "get_weather",
    description: "Get today's current weather for a city.",
    input_schema: {
      type: "object",
      properties: {
        city: { type: "string", description: "The city to check" },
      },
      required: ["city"],
    },
  },
  {
    name: "get_forecast",
    description: "Get the weather forecast for the next few days for a city.",
    input_schema: {
      type: "object",
      properties: {
        city: { type: "string", description: "The city to check" },
      },
      required: ["city"],
    },
  },
];

// Two hardcoded lookups. In a real app these would call a weather service.
const getWeather = (city: string) => `${city} today: 34F, snow flurries`;
const getForecast = (city: string) =>
  `${city}, next three days: 38F, 45F, and 52F, sunny`;

function runTool(name: string, input: unknown): string {
  const { city } = input as { city: string };
  switch (name) {
    case "get_weather":
      return getWeather(city);
    case "get_forecast":
      return getForecast(city);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

const messages: Anthropic.MessageParam[] = [
  {
    role: "user",
    content:
      "I'm packing for a three-day trip to Denver. What's the weather today and over the next few days?",
  },
];

const MAX_ITERATIONS = 10;
let callOrder = 0;

for (let i = 1; i <= MAX_ITERATIONS; i++) {
  const response = await client.messages.create({
    model: "claude-sonnet-5",
    max_tokens: 16000, // thinking tokens count toward this limit
    messages,
    tools,
  });

  const toolUses = response.content.filter(
    (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
  );

  console.log(
    `\n[iteración ${i}] stop_reason=${response.stop_reason} | herramientas pedidas en esta vuelta: ${toolUses.length}${toolUses.length > 1 ? " (en paralelo)" : ""}`,
  );

  if (response.stop_reason !== "tool_use") {
    if (response.stop_reason !== "end_turn") {
      console.log(`Stopped early: ${response.stop_reason}`);
    }
    for (const block of response.content) {
      if (block.type === "text") console.log(`\n${block.text}`);
    }
    break;
  }

  messages.push({ role: "assistant", content: response.content });

  const toolResults: Anthropic.ToolResultBlockParam[] = toolUses.map((block) => {
    callOrder++;
    console.log(`  #${callOrder} -> ${block.name}(${JSON.stringify(block.input)})`);
    try {
      return { type: "tool_result", tool_use_id: block.id, content: runTool(block.name, block.input) };
    } catch (err) {
      return { type: "tool_result", tool_use_id: block.id, content: String(err), is_error: true };
    }
  });

  // All results go back in ONE user message.
  messages.push({ role: "user", content: toolResults });
}
