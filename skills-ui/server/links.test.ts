import { afterEach, describe, expect, test } from "bun:test";
import {
  lstat,
  mkdir,
  mkdtemp,
  readlink,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createLinkManager, expandPath, parseTargets } from "./links";

const temps: string[] = [];

async function tempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

async function setup() {
  const root = await tempDir("skills-link-");
  const skillsRoot = path.join(root, "skills");
  const project = path.join(root, "my-app");
  const skillDir = path.join(skillsRoot, "better-ui");
  await mkdir(skillDir, { recursive: true });
  await mkdir(project, { recursive: true });
  await writeFile(path.join(skillDir, "SKILL.md"), "---\nname: better-ui\n---\n");
  const manager = createLinkManager({
    skillsRoot,
    storePath: path.join(root, "projects.json"),
  });
  return { root, skillsRoot, project, skillDir, manager };
}

describe("parseTargets", () => {
  test("defaults to both locations", () => {
    expect(parseTargets(undefined)).toEqual(["claude", "agents"]);
  });

  test("rejects empty or invalid values", () => {
    expect(() => parseTargets([])).toThrow(/at least one location/);
    expect(() => parseTargets(["nope"])).toThrow(/agents/);
  });
});

describe("expandPath", () => {
  test("expands ~", () => {
    const home = expandPath("~");
    expect(expandPath("~/Desktop")).toBe(path.join(home, "Desktop"));
  });
});

describe("link manager", () => {
  test("creates symlinks in .claude/skills and .agents/skills", async () => {
    const { manager, project, skillDir } = await setup();
    const result = await manager.linkSkill("better-ui", project, [
      "claude",
      "agents",
    ]);
    expect(result.ok).toBe(true);
    expect(result.results.map((r) => r.status)).toEqual(["created", "created"]);

    const claude = path.join(project, ".claude/skills/better-ui");
    const agents = path.join(project, ".agents/skills/better-ui");
    expect((await lstat(claude)).isSymbolicLink()).toBe(true);
    expect((await lstat(agents)).isSymbolicLink()).toBe(true);
    expect(await readlink(claude)).toBe(skillDir);
    expect(await readlink(agents)).toBe(skillDir);
  });

  test("is idempotent when already linked", async () => {
    const { manager, project } = await setup();
    await manager.linkSkill("better-ui", project, ["claude"]);
    const again = await manager.linkSkill("better-ui", project, ["claude"]);
    expect(again.results[0]?.status).toBe("already");
  });

  test("replaces a symlink that points elsewhere", async () => {
    const { manager, project, skillDir, skillsRoot } = await setup();
    const destDir = path.join(project, ".claude/skills");
    await mkdir(destDir, { recursive: true });
    const dest = path.join(destDir, "better-ui");
    await mkdir(path.join(skillsRoot, "other"), { recursive: true });
    await Bun.write(path.join(skillsRoot, "other", "SKILL.md"), "x");
    const { symlink } = await import("node:fs/promises");
    await symlink(path.join(skillsRoot, "other"), dest);

    const result = await manager.linkSkill("better-ui", project, ["claude"]);
    expect(result.results[0]?.status).toBe("replaced");
    expect(await readlink(dest)).toBe(skillDir);
  });

  test("refuses to overwrite a real folder", async () => {
    const { manager, project } = await setup();
    const dest = path.join(project, ".claude/skills/better-ui");
    await mkdir(dest, { recursive: true });
    await writeFile(path.join(dest, "SKILL.md"), "nope");

    const result = await manager.linkSkill("better-ui", project, ["claude"]);
    expect(result.ok).toBe(false);
    expect(result.results[0]?.status).toBe("error");
    expect(result.results[0]?.error).toMatch(/real folder/);
  });

  test("unlinks only the symlink", async () => {
    const { manager, project } = await setup();
    await manager.linkSkill("better-ui", project, ["claude", "agents"]);
    const removed = await manager.unlinkSkill("better-ui", project, ["claude"]);
    expect(removed.results[0]?.status).toBe("removed");

    const claude = path.join(project, ".claude/skills/better-ui");
    const agents = path.join(project, ".agents/skills/better-ui");
    expect(
      await lstat(claude)
        .then(() => true)
        .catch(() => false),
    ).toBe(false);
    expect((await lstat(agents)).isSymbolicLink()).toBe(true);
  });

  test("remembers the project after linking", async () => {
    const { manager, project } = await setup();
    await manager.linkSkill("better-ui", project, ["agents"]);
    const listed = await manager.listProjects();
    expect(listed.projects[0]?.path).toBe(project);
    expect(listed.lastProjectPath).toBe(project);

    const links = await manager.getSkillLinks("better-ui");
    expect(links.projects[0]?.targets.find((t) => t.id === "agents")?.linked).toBe(
      true,
    );
    expect(links.projects[0]?.targets.find((t) => t.id === "claude")?.linked).toBe(
      false,
    );
  });

  test("browse lists subfolders", async () => {
    const { manager, root } = await setup();
    const listed = await manager.browse(root);
    expect(listed.entries.map((e) => e.name).sort()).toEqual(["my-app", "skills"]);
  });
});
