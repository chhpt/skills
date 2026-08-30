/**
 * Classify skills into functional groups with the local `pi` agent.
 *
 * Reads every skill's name + description from SKILLS_ROOT, asks Claude to
 * assign each skill to a functional group, and writes skill-groups.json.
 * Re-run periodically (e.g. via cron) to pick up newly installed skills.
 *
 * Usage: bun run classify
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS_ROOT = path.resolve(
  process.env.SKILLS_ROOT ?? path.join(ROOT, "../skills"),
);
const GROUPS_FILE = path.resolve(
  process.env.SKILL_GROUPS_FILE ?? path.join(ROOT, "skill-groups.json"),
);

type Category = { id: string; label: string };

/**
 * Extract the `description` frontmatter value from a SKILL.md, handling YAML
 * block scalars (`>-`, `>-`, `|`, `|`, and indented continuation lines).
 * Falls back to collecting indented lines after `description:` so folded/block
 * descriptions aren't lost to a one-line regex.
 */
function extractDescription(raw: string): string {
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/^description:\s*(.*)$/.test(line)) continue;
    const heading = line.match(/^description:\s*(.*)$/)![1];
    // Block scalar marker: fold indented continuation lines into one paragraph.
    if (/^(>|-?|\|)[-+]?\s*$/.test(heading.trim())) {
      const body: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        const next = lines[j];
        if (!next.startsWith(" ") && next.trim() !== "") break;
        if (next.trim() === "") continue;
        body.push(next.trim());
      }
      return body.join(" ").slice(0, 300);
    }
    // Inline scalar: strip surrounding quotes.
    return heading.replace(/^["']|["']$/g, "").slice(0, 300);
  }
  return "";
}
type SkillGroups = {
  updatedAt: string;
  categories: Category[];
  skills: Record<string, string>;
};

async function readSkills(): Promise<{ id: string; description: string }[]> {
  const entries = await readdir(SKILLS_ROOT, { withFileTypes: true });
  const skills: { id: string; description: string }[] = [];
  for (const entry of entries) {
    if ((!entry.isDirectory() && !entry.isSymbolicLink()) || entry.name.startsWith("."))
      continue;
    const skillMd = path.join(SKILLS_ROOT, entry.name, "SKILL.md");
    if (!existsSync(skillMd)) continue;
    const raw = await readFile(skillMd, "utf8");
    skills.push({
      id: entry.name,
      description: extractDescription(raw),
    });
  }
  return skills.sort((a, b) => a.id.localeCompare(b.id));
}

async function readExisting(): Promise<SkillGroups | null> {
  if (!existsSync(GROUPS_FILE)) return null;
  try {
    return JSON.parse(await readFile(GROUPS_FILE, "utf8")) as SkillGroups;
  } catch {
    return null;
  }
}

function buildPrompt(
  skills: { id: string; description: string }[],
  existing: SkillGroups | null,
): string {
  const lines = skills.map((s) => `- ${s.id}: ${s.description}`).join("\n");
  const existingBlock = existing
    ? `\nExisting groups (keep these ids stable; reuse them whenever they fit):\n${existing.categories
        .map((c) => `- ${c.id} (${c.label})`)
        .join("\n")}\n`
    : "";
  return `You are classifying agent skills into functional groups for a skill manager UI.

Skills:
${lines}
${existingBlock}
Rules:
- Assign EVERY skill to exactly one group.
- Aim for 5-10 groups total; create a new group only when no existing one fits.
- Group ids must be short kebab-case English (e.g. "image-design"); labels should be concise Chinese (e.g. "图像与视觉设计").
- Order categories from most content-oriented to most technical.

Respond with ONLY a JSON object (no markdown fences, no commentary):
{"categories": [{"id": "...", "label": "..."}], "skills": {"<skill-id>": "<category-id>", ...}}`;
}

async function classify(): Promise<SkillGroups> {
  const skills = await readSkills();
  if (skills.length === 0) throw new Error(`No skills found in ${SKILLS_ROOT}`);
  const existing = await readExisting();

  console.log(`Classifying ${skills.length} skills via pi agent…`);
  const proc = Bun.spawn(
    ["pi", "-p", "--no-tools", "--no-session", buildPrompt(skills, existing)],
    {
      stdout: "pipe",
      stderr: "inherit",
    },
  );
  const output = await new Response(proc.stdout).text();
  const code = await proc.exited;
  if (code !== 0) throw new Error(`pi agent exited with code ${code}`);

  const jsonMatch = output.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error(`No JSON object in pi output:\n${output}`);
  const parsed = JSON.parse(jsonMatch[0]) as Omit<SkillGroups, "updatedAt">;

  if (!Array.isArray(parsed.categories) || typeof parsed.skills !== "object")
    throw new Error("Unexpected JSON shape from pi output");

  const validIds = new Set(parsed.categories.map((c) => c.id));
  const unmapped = skills.filter((s) => !validIds.has(parsed.skills[s.id]));
  if (unmapped.length > 0)
    console.warn(
      `Warning: ${unmapped.length} skills left unmapped: ${unmapped.map((s) => s.id).join(", ")}`,
    );

  return { updatedAt: new Date().toISOString().slice(0, 10), ...parsed };
}

const groups = await classify();
await writeFile(GROUPS_FILE, JSON.stringify(groups, null, 2) + "\n");
console.log(
  `Wrote ${GROUPS_FILE}: ${groups.categories.length} groups, ${Object.keys(groups.skills).length} skills.`,
);
