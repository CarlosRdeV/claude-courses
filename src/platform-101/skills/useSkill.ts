import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";

const client = new Anthropic();
const { id: skillId } = JSON.parse(fs.readFileSync(".skill-id.json", "utf8"));

// Tool version from the course by default; pass another as CLI arg to compare.
const CODE_EXEC = process.argv[2] ?? "code_execution_20250825";

const activityLog = `
[09:02] ana DONE: Merged PR #412 - pagination for orders API
[09:15] luis WIP: Migrating billing service to Postgres 16
[09:40] maria BLOCKED: Waiting on security review for SSO integration
[10:05] ana REVIEW: Refactor of checkout validation
[10:30] pedro INCIDENT: prod outage in payments webhook, rolled back v2.3.1
[11:00] luis DONE: Fixed flaky test in inventory module
[11:20] maria DONE: Updated onboarding docs
[12:10] pedro WIP: Root cause analysis for payments webhook
[13:00] ana DEPLOYED: Orders API v1.8 to staging
[14:30] luis BLOCKED: Customer data export needs legal approval
`.trim();

const response = await client.messages.create({
  model: "claude-opus-5",
  max_tokens: 16000, // thinking + report
  container: {
    skills: [{ type: "custom", skill_id: skillId, version: "latest" }],
  },
  tools: [{ type: CODE_EXEC, name: "code_execution" } as Anthropic.ToolUnion],
  messages: [
    {
      role: "user",
      content: `Generate the daily status report from this activity log (date: 2026-11-26):\n\n${activityLog}`,
    },
  ],
});

console.log(`tool: ${CODE_EXEC} | stop_reason=${response.stop_reason} | in=${response.usage.input_tokens} out=${response.usage.output_tokens}`);
console.log(`container: ${response.container?.id} | skills cargadas: ${JSON.stringify(response.container?.skills)}`);

for (const block of response.content) {
  if (block.type === "server_tool_use") {
    console.log(`[server_tool_use] ${JSON.stringify(block.input).slice(0, 200)}`);
  } else if (block.type === "text") {
    console.log(`\n${block.text}`);
  }
}
