import Anthropic from "@anthropic-ai/sdk";
import { existsSync, writeFileSync } from "node:fs";

// Setup (ONCE): environment + agent are persistent, versioned objects.
// No model call here -> free. IDs are saved and reused by every session.
const client = new Anthropic();
const CONFIG = ".managed-agent.json";

if (existsSync(CONFIG)) {
  console.log(`${CONFIG} ya existe; no se crea nada nuevo. Bórralo solo si quieres recrear todo.`);
  process.exit(0);
}

// Sandbox: cloud container, no internet (limited + no hosts), no package installs.
// The course version would add `packages` (lighthouse, puppeteer) + allow_package_managers.
const environment = await client.beta.environments.create({
  name: "kanban-web-perf-env",
  config: {
    type: "cloud",
    networking: { type: "limited", allow_package_managers: false, allow_mcp_servers: false, allowed_hosts: [] },
  },
});

const agent = await client.beta.agents.create({
  name: "Web Performance Ticket Worker",
  model: "claude-sonnet-5-5", // cheaper than Opus; enough for static HTML edits
  system:
    "Eres un ingeniero de rendimiento web. Trabajas sobre el sitio montado en /workspace/site. " +
    "Haz cambios mínimos y seguros, no cambies el texto visible. Escribe los entregables en /mnt/session/outputs/.",
  tools: [
    {
      type: "agent_toolset_20260401",
      // Isolated container, no network, no secrets -> allow its tools without asking.
      default_config: { enabled: true, permission_policy: { type: "always_allow" } },
      configs: [
        { name: "web_fetch", enabled: false },
        { name: "web_search", enabled: false },
      ],
    },
  ],
});

writeFileSync(CONFIG, JSON.stringify({ environment_id: environment.id, agent_id: agent.id, agent_version: agent.version }, null, 2));
console.log(`Environment: ${environment.id}`);
console.log(`Agent: ${agent.id} (versión ${agent.version})`);
console.log(`Guardado en ${CONFIG}`);
