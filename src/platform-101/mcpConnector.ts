import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();
const MODEL = "claude-opus-5";

// Public MCP server, no auth needed. For Linear, use
// { url: "https://mcp.linear.app/mcp", name: "linear", authorization_token: process.env.LINEAR_MCP_TOKEN }
const SERVER: Anthropic.Beta.BetaRequestMCPServerURLDefinition = {
  type: "url",
  url: "https://mcp.deepwiki.com/mcp",
  name: "deepwiki",
};

async function ask(
  label: string,
  toolset: Anthropic.Beta.BetaMCPToolset,
  prompt: string,
  beta = "mcp-client-2025-11-20",
) {
  console.log(`\n================ ${label} ================`);
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: [beta],
    mcp_servers: [SERVER],
    tools: [toolset],
    messages: [{ role: "user", content: prompt }],
  });

  for (const block of response.content) {
    switch (block.type) {
      case "mcp_tool_listing":
        console.log(`[mcp_tool_listing] ${block.mcp_server_name}: lo que el API recibió del servidor`);
        for (const t of block.tools) {
          console.log(`   - ${t.name}: ${(t.description ?? "").split("\n")[0].slice(0, 90)}`);
          console.log(`     schema: ${JSON.stringify(t.input_schema).slice(0, 160)}`);
        }
        break;
      case "mcp_tool_use":
        console.log(`[mcp_tool_use] ${block.server_name}.${block.name}(${JSON.stringify(block.input)})`);
        break;
      case "mcp_tool_result": {
        const text = Array.isArray(block.content)
          ? block.content.map((c) => c.text).join(" ")
          : String(block.content);
        console.log(`[mcp_tool_result] is_error=${block.is_error} | ${text.replace(/\s+/g, " ").slice(0, 300)}...`);
        break;
      }
      case "text":
        console.log(`[text] ${block.text}`);
        break;
      case "thinking":
        break; // hidden by default (empty)
      default:
        console.log(`[${block.type}]`);
    }
  }
  console.log(`\nstop_reason=${response.stop_reason} | input_tokens=${response.usage.input_tokens} | output_tokens=${response.usage.output_tokens}`);
}

// 1) Discovery: all tools enabled (default). Newer beta also returns the
//    raw tool listing, so we can see exactly what Claude was given.
await ask(
  "1) Descubrir: todas las herramientas",
  { type: "mcp_toolset", mcp_server_name: "deepwiki" },
  "What tools do you have available? One line each.",
  "mcp-client-2026-09-15",
);

// 2) Allowlist: only one tool reaches Claude.
const allowlist: Anthropic.Beta.BetaMCPToolset = {
  type: "mcp_toolset",
  mcp_server_name: "deepwiki",
  default_config: { enabled: false },
  // Must match the server's exact tool name. A wrong name (e.g. "ask_question")
  // is NOT an error: it is silently ignored and Claude ends up with no tools.
  configs: { ask_wiki_question: { enabled: true } },
};
await ask("2) Allowlist: solo ask_wiki_question", allowlist, "What tools do you have available? One line each.");

// 3) Real use: Claude calls the MCP tool; Anthropic runs it against the server.
await ask(
  "3) Uso real",
  allowlist,
  "Using DeepWiki, explain in 3 bullet points what the toolRunner helper does in the GitHub repo anthropics/anthropic-sdk-typescript.",
);
