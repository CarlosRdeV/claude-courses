import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();
const MODEL = "claude-opus-5";

// Server tools: Anthropic runs them. No runTool, no loop on our side.
// The version lives in `type` (date-stamped); you choose when to upgrade.
async function run(label: string, tools: Anthropic.ToolUnion[], prompt: string) {
  console.log(`\n================ ${label} ================`);
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];

  // Server tools can return stop_reason "pause_turn" on long turns:
  // send the response back as-is and the server resumes where it left off.
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 16000, // thinking tokens count toward this limit
      tools,
      messages,
    });

    for (const block of response.content) {
      switch (block.type) {
        case "server_tool_use":
          console.log(`[server_tool_use] ${block.name} — ${JSON.stringify(block.input).slice(0, 300)}`);
          break;
        case "web_search_tool_result":
          if (Array.isArray(block.content)) {
            console.log(`[web_search_tool_result] ${block.content.length} resultados:`);
            for (const r of block.content.slice(0, 5)) console.log(`   - ${r.title} (${r.url})`);
          } else {
            console.log(`[web_search_tool_result] ERROR: ${block.content.error_code}`);
          }
          break;
        case "web_fetch_tool_result":
          console.log(`[web_fetch_tool_result] ${JSON.stringify(block.content).slice(0, 200)}...`);
          break;
        case "bash_code_execution_tool_result":
          if ("stdout" in block.content) {
            console.log(`[bash_code_execution_tool_result] stdout:\n${block.content.stdout}`);
            if (block.content.stderr) console.log(`stderr: ${block.content.stderr}`);
          } else {
            console.log(`[bash_code_execution_tool_result] ${JSON.stringify(block.content)}`);
          }
          break;
        case "text":
          console.log(`[text] ${block.text}`);
          break;
        default:
          console.log(`[${block.type}] ${JSON.stringify(block).slice(0, 300)}`);
      }
    }

    const u = response.usage;
    console.log(
      `\nstop_reason=${response.stop_reason} | in=${u.input_tokens} out=${u.output_tokens} | server_tool_use=${JSON.stringify(u.server_tool_use ?? {})}`,
    );

    if (response.stop_reason !== "pause_turn") return;
    messages.push({ role: "assistant", content: response.content });
  }
}

// 1) Web search
await run(
  "1) web_search",
  [{ type: "web_search_20260209", name: "web_search", max_uses: 3 }],
  "What is Anthropic's latest model release? Answer in one sentence.",
);

// 2) Code execution — the version from the course
await run(
  "2a) code_execution_20260120 (versión del curso)",
  [{ type: "code_execution_20260120", name: "code_execution" }],
  "Calculate the mean and standard deviation of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]",
);

// 2b) Code execution — newer version, to compare the block types
await run(
  "2b) code_execution_20260521 (versión más nueva)",
  [{ type: "code_execution_20260521", name: "code_execution" }],
  "Calculate the mean and standard deviation of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]",
);

// 3) Web fetch — only fetches URLs that already appear in the conversation
await run(
  "3) web_fetch",
  [{ type: "web_fetch_20260209", name: "web_fetch", max_uses: 2 }],
  "Fetch https://platform.claude.com/docs/en/about-claude/models/overview and list the model names in the main comparison table. One line.",
);
