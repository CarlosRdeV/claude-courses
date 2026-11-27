import Anthropic from "@anthropic-ai/sdk";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

// Course practice "Create your first managed agent": the 4 primitives in order.
const client = new Anthropic();
const CONFIG = ".line-counter.json";

// Steps 1-2 (once): Agent + Environment are reusable. The course creates them on
// every run; we create them the first time and reuse the saved IDs afterwards.
let ids: { agent_id: string; environment_id: string };
if (existsSync(CONFIG)) {
  ids = JSON.parse(readFileSync(CONFIG, "utf8"));
  console.log(`Reutilizando agent ${ids.agent_id} y environment ${ids.environment_id}`);
} else {
  // 1) Agent = the persona: model + system prompt + toolset.
  const agent = await client.beta.agents.create({
    name: "Line Counter",
    model: "claude-opus-5",
    system: "You are a helpful agent that completes small file tasks.",
    // Bundled toolset; its default permission policy is always_allow.
    tools: [{ type: "agent_toolset_20260401", default_config: { enabled: true } }],
  });

  // 2) Environment = where it runs: cloud sandbox, limited network, no hosts.
  const environment = await client.beta.environments.create({
    name: "line-counter-env",
    config: { type: "cloud", networking: { type: "limited" } },
  });

  ids = { agent_id: agent.id, environment_id: environment.id };
  writeFileSync(CONFIG, JSON.stringify(ids, null, 2));
  console.log(`Creado agent ${agent.id} (v${agent.version}) y environment ${environment.id}`);
}

// 3) Session = one run of the agent inside the environment (the unit of work).
const session = await client.beta.sessions.create({
  agent: ids.agent_id, // string = latest version
  environment_id: ids.environment_id,
  title: "Count lines demo",
});
console.log(`Sesión ${session.id}\n`);

// 4) Open the stream FIRST (it only delivers events after it opens), then kick off.
const stream = await client.beta.sessions.events.stream(session.id);
await client.beta.sessions.events.send(session.id, {
  events: [
    {
      type: "user.message",
      content: [{ type: "text", text: "Create a file in the temp directory, count its lines, and report back." }],
    },
  ],
});

// 5) Consume the stream: the three event types that matter for this demo.
for await (const event of stream) {
  if (event.type === "agent.message") {
    for (const block of event.content) if (block.type === "text") process.stdout.write(block.text);
  } else if (event.type === "agent.tool_use") {
    console.log(`\n[tool] ${event.name} ${JSON.stringify(event.input).slice(0, 120)}`);
  } else if (event.type === "session.status_idle") {
    // The course stops at the first idle; a real app checks why it stopped.
    console.log(`\n--- Agent done (stop_reason: ${event.stop_reason.type}) ---`);
    if (event.stop_reason.type !== "requires_action") break;
  }
}

const { usage } = await client.beta.sessions.retrieve(session.id);
const cost = usage?.list_cost ? `$${(Number(usage.list_cost.amount) / 100).toFixed(2)}` : "n/d";
console.log(`Costo: ${cost} | activo ${usage?.active_seconds}s | in=${usage?.input_tokens} out=${usage?.output_tokens} cache_read=${usage?.cache_read_input_tokens}`);
