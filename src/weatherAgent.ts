import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

// The tools array tells Claude what is available:
// a name, a description, and a JSON schema for the inputs.
const tools: Anthropic.Tool[] = [
  {
    name: "get_weather",
    description: "Get the current weather for a city.",
    input_schema: {
      type: "object",
      properties: {
        city: { type: "string", description: "The city to get weather for" },
      },
      required: ["city"],
    },
  },
];

// Hardcoded lookup. In a real app this would call your DB, an API, etc.
// Claude never runs this: it only asks for it, and YOUR code runs it.
function runTool(name: string, input: unknown): string {
  if (name === "get_weather") {
    const { city } = input as { city: string };
    return `Weather in ${city}: 95F, sunny`;
  }
  throw new Error(`Unknown tool: ${name}`);
}

const messages: Anthropic.MessageParam[] = [
  { role: "user", content: "What should I wear in Austin today?" },
];

const MAX_ITERATIONS = 10; // safety net: avoid an infinite (and costly) loop

for (let i = 1; i <= MAX_ITERATIONS; i++) {
  const response = await client.messages.create({
    model: "claude-sonnet-5",
    // Thinking tokens count toward max_tokens, so leave room.
    max_tokens: 16000,
    tools,
    messages,
  });

  console.log(
    `\n[iteración ${i}] stop_reason=${response.stop_reason} | mensajes enviados=${messages.length} | tokens in=${response.usage.input_tokens} out=${response.usage.output_tokens}`,
  );

  if (response.stop_reason === "end_turn") {
    // Claude is done: print the final text and exit.
    for (const block of response.content) {
      if (block.type === "text") console.log(`\n${block.text}`);
    }
    break;
  }

  if (response.stop_reason === "tool_use") {
    // Run every tool_use block (there can be several in parallel)
    // and return ALL results in a single user message.
    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      console.log(`  -> Claude pide: ${block.name}(${JSON.stringify(block.input)})`);
      try {
        const result = runTool(block.name, block.input);
        console.log(`  <- resultado: ${result}`);
        toolResults.push({ type: "tool_result", tool_use_id: block.id, content: result });
      } catch (err) {
        // Report the failure to Claude instead of crashing the loop.
        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: String(err),
          is_error: true,
        });
      }
    }

    // Append Claude's full response (not just the text) and our results,
    // then loop again so Claude can use them.
    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: toolResults });
    continue;
  }

  // Any other stop reason (max_tokens, refusal...): nothing changed in
  // messages, so looping again would pay for the same request forever.
  console.log(`Stopped early: ${response.stop_reason}`);
  break;
}
