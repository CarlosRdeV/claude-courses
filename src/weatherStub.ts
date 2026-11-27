import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

// Lesson 12: placeholders filled in by Claude Code from a single prompt.

const client = new Anthropic();

export interface Weather {
  city: string;
  temperatureC: number;
  conditions: string;
}

// Simulated data; unknown cities get a deterministic fallback.
const MOCK_WEATHER: Record<string, Omit<Weather, "city">> = {
  lima: { temperatureC: 19, conditions: "nublado" },
  madrid: { temperatureC: 8, conditions: "despejado" },
  "ciudad de mexico": { temperatureC: 22, conditions: "soleado" },
};

/** Accepts a city and returns its temperature and conditions. */
export function getWeather(city: string): Weather {
  const key = city.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return { city, ...(MOCK_WEATHER[key] ?? { temperatureC: 15, conditions: "parcialmente nublado" }) };
}

const weatherTool = betaZodTool({
  name: "get_weather",
  description: "Get the current temperature (°C) and conditions for one city.",
  inputSchema: z.object({ city: z.string().describe("City name, e.g. Lima") }),
  run: async ({ city }) => {
    console.log(`  -> get_weather(${city})`);
    return JSON.stringify(getWeather(city));
  },
});

/** Answers `prompt` using the Claude TypeScript SDK's tool runner with getWeather as a tool. */
export async function run(prompt: string): Promise<string> {
  const runner = client.beta.messages.toolRunner({
    model: "claude-sonnet-5-5",
    max_tokens: 16000,
    max_iterations: 5,
    tools: [weatherTool],
    messages: [{ role: "user", content: prompt }],
  });
  // runUntilDone() drives the loop itself; done() only waits for someone else
  // to iterate the runner (for await), so alone it never resolves.
  const final = await runner.runUntilDone();
  if (final.stop_reason !== "end_turn") console.log(`Stopped early: ${final.stop_reason}`);
  return final.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
}

const answer = await run("¿Qué clima hace en Lima y en Madrid?");
console.log(answer);
