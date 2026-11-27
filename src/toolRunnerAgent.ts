import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

const client = new Anthropic();

// Same two hardcoded lookups as twoToolsAgent.ts.
const getWeather = (city: string) => `${city} today: 34F, snow flurries`;
const getForecast = (city: string) =>
  `${city}, next three days: 38F, 45F, and 52F, sunny`;

// Each tool = schema + description + run function, in one place.
// Zod generates the JSON schema AND types the input (`city` is a string).
const weatherTool = betaZodTool({
  name: "get_weather",
  description: "Get today's current weather for a city.",
  inputSchema: z.object({
    city: z.string().describe("The city to check"),
  }),
  run: async ({ city }) => {
    console.log(`  -> get_weather(${city})`);
    return getWeather(city);
  },
});

const forecastTool = betaZodTool({
  name: "get_forecast",
  description: "Get the weather forecast for the next few days for a city.",
  inputSchema: z.object({
    city: z.string().describe("The city to check"),
  }),
  run: async ({ city }) => {
    console.log(`  -> get_forecast(${city})`);
    return getForecast(city);
  },
});

// The runner IS the agent loop: call Claude, run requested tools,
// append results, repeat until Claude stops asking for tools.
const runner = client.beta.messages.toolRunner({
  model: "claude-sonnet-5",
  max_tokens: 16000, // thinking tokens count toward this limit
  max_iterations: 10, // same safety net as our manual loop
  messages: [
    {
      role: "user",
      content:
        "I'm packing for a three-day trip to Denver. What's the weather today and over the next few days?",
    },
  ],
  tools: [weatherTool, forecastTool],
});

// Optional: iterate to watch each turn of the loop.
// (`const finalMessage = await runner;` alone would also work.)
let i = 0;
for await (const message of runner) {
  i++;
  console.log(`[iteración ${i}] stop_reason=${message.stop_reason}`);
}

const finalMessage = await runner.done();
if (finalMessage.stop_reason !== "end_turn") {
  console.log(`Stopped early: ${finalMessage.stop_reason}`);
}
for (const block of finalMessage.content) {
  if (block.type === "text") console.log(`\n${block.text}`);
}
