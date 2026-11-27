import Anthropic, { toFile } from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";

// Uploads skills/status-report-skill/ as a custom Skill and saves its ID.
// TypeScript has no `files_from_dir` helper: we walk the folder ourselves and
// keep the "status-report-skill/..." prefix, because the API requires every
// file under one top-level directory with SKILL.md at its root.
const client = new Anthropic();
const SKILL_DIR = "skills/status-report-skill";
const ID_FILE = ".skill-id.json";

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}

if (fs.existsSync(ID_FILE)) {
  const { id } = JSON.parse(fs.readFileSync(ID_FILE, "utf8"));
  console.log(`Skill ya creada: ${id} (borra ${ID_FILE} para crear otra)`);
  process.exit(0);
}

const root = path.dirname(SKILL_DIR); // "skills"
const files = await Promise.all(
  walk(SKILL_DIR).map((p) =>
    toFile(fs.createReadStream(p), path.relative(root, p)), // "status-report-skill/SKILL.md"
  ),
);
console.log("Subiendo:", walk(SKILL_DIR).map((p) => path.relative(root, p)));

const skill = await client.skills.create({
  display_name: "Status Report Generator",
  files,
});

fs.writeFileSync(ID_FILE, JSON.stringify({ id: skill.id }, null, 2));
console.log(`Skill creada: ${skill.id} | versión: ${skill.latest_version_id} | source: ${JSON.stringify(skill.source)}`);
