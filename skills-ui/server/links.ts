import {
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  realpath,
  rename,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export const TARGET_DEFS = [
  {
    id: "claude" as const,
    label: "Claude",
    relativeDir: ".claude/skills",
  },
  {
    id: "agents" as const,
    label: "Agents",
    relativeDir: ".agents/skills",
  },
];

export type TargetId = (typeof TARGET_DEFS)[number]["id"];

export type LinkError = Error & { status: number };

export type ProjectRecord = {
  path: string;
  name: string;
  addedAt: string;
};

export type ProjectStore = {
  projects: ProjectRecord[];
  lastProjectPath: string | null;
};

export type LinkTargetStatus = {
  id: TargetId;
  label: string;
  relativeDir: string;
  path: string;
  exists: boolean;
  type?: "symlink" | "dir" | "file";
  target?: string;
  ours?: boolean;
  linked: boolean;
};

export type ProjectLinkStatus = {
  projectPath: string;
  projectName: string;
  missing: boolean;
  targets: LinkTargetStatus[];
};

export type SkillLinks = {
  skillId: string;
  skillDir: string;
  projects: ProjectLinkStatus[];
};

export type TargetResult = {
  id: TargetId;
  status: "created" | "already" | "replaced" | "removed" | "skipped" | "error";
  error?: string;
  path: string;
};

export type MutateResult = {
  ok: boolean;
  results: TargetResult[];
  links: SkillLinks;
};

export type BrowseEntry = {
  name: string;
  path: string;
};

export type BrowseResult = {
  path: string;
  parent: string | null;
  home: string;
  entries: BrowseEntry[];
};

type Inspected = {
  exists: boolean;
  type?: "symlink" | "dir" | "file";
  target?: string;
  ours?: boolean;
};

const SKIP_BROWSE = new Set([
  "node_modules",
  ".git",
  "dist",
  "__pycache__",
  ".DS_Store",
  ".venv",
  "venv",
]);

function linkError(message: string, status = 400): LinkError {
  const err = new Error(message) as LinkError;
  err.status = status;
  return err;
}

export function isLinkError(e: unknown): e is LinkError {
  return e instanceof Error && typeof (e as LinkError).status === "number";
}

export function isTargetId(value: unknown): value is TargetId {
  return value === "agents" || value === "claude";
}

export function parseTargets(value: unknown): TargetId[] {
  if (value == null) return TARGET_DEFS.map((t) => t.id);
  if (!Array.isArray(value) || value.length === 0) {
    throw linkError("Choose at least one location: agents or claude.");
  }
  const out: TargetId[] = [];
  for (const item of value) {
    if (!isTargetId(item)) {
      throw linkError('targets must be "agents" and/or "claude".');
    }
    if (!out.includes(item)) out.push(item);
  }
  return out;
}

export function expandPath(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) throw linkError("Enter a project folder path.");
  if (trimmed.includes("\0")) throw linkError("Invalid path.");
  if (trimmed === "~") return homedir();
  if (trimmed.startsWith("~/")) {
    return path.resolve(path.join(homedir(), trimmed.slice(2)));
  }
  if (path.isAbsolute(trimmed)) return path.resolve(trimmed);
  return path.resolve(homedir(), trimmed);
}

function isSafeId(id: string): boolean {
  return (
    id.length > 0 &&
    id.length < 200 &&
    !id.includes("..") &&
    !id.includes("/") &&
    !id.includes("\\") &&
    !path.isAbsolute(id)
  );
}

function emptyStore(): ProjectStore {
  return { projects: [], lastProjectPath: null };
}

export function createLinkManager(opts: {
  skillsRoot: string;
  storePath: string;
}) {
  const skillsRoot = path.resolve(opts.skillsRoot);
  const storePath = path.resolve(opts.storePath);

  function resolveSkillDir(id: string): string {
    if (!isSafeId(id)) throw linkError("Invalid skill id.", 400);
    const skillDir = path.resolve(skillsRoot, id);
    if (!skillDir.startsWith(skillsRoot + path.sep) && skillDir !== skillsRoot) {
      throw linkError("Invalid skill id.", 400);
    }
    if (!existsSync(path.join(skillDir, "SKILL.md"))) {
      throw linkError("Skill not found.", 404);
    }
    return skillDir;
  }

  async function loadStore(): Promise<ProjectStore> {
    try {
      const raw = JSON.parse(await readFile(storePath, "utf8")) as ProjectStore;
      if (!raw || !Array.isArray(raw.projects)) return emptyStore();
      return {
        projects: raw.projects.filter(
          (p) => p && typeof p.path === "string" && p.path.length > 0,
        ),
        lastProjectPath:
          typeof raw.lastProjectPath === "string" ? raw.lastProjectPath : null,
      };
    } catch {
      return emptyStore();
    }
  }

  async function saveStore(store: ProjectStore): Promise<void> {
    await mkdir(path.dirname(storePath), { recursive: true });
    const tmp = `${storePath}.${process.pid}.tmp`;
    await writeFile(tmp, `${JSON.stringify(store, null, 2)}\n`, "utf8");
    await rename(tmp, storePath);
  }

  async function rememberProject(projectPath: string): Promise<ProjectStore> {
    const store = await loadStore();
    const now = new Date().toISOString();
    const existing = store.projects.find((p) => p.path === projectPath);
    const record: ProjectRecord = existing
      ? { ...existing, name: path.basename(projectPath) || projectPath }
      : {
          path: projectPath,
          name: path.basename(projectPath) || projectPath,
          addedAt: now,
        };
    store.projects = [
      record,
      ...store.projects.filter((p) => p.path !== projectPath),
    ];
    store.lastProjectPath = projectPath;
    await saveStore(store);
    return store;
  }

  async function inspectDest(
    dest: string,
    skillDir: string,
  ): Promise<Inspected> {
    let st;
    try {
      st = await lstat(dest);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") {
        return { exists: false };
      }
      throw e;
    }

    if (st.isSymbolicLink()) {
      const target = await readlink(dest);
      const resolved = path.resolve(path.dirname(dest), target);
      let ours = path.normalize(resolved) === path.normalize(skillDir);
      try {
        const [a, b] = await Promise.all([
          realpath(resolved),
          realpath(skillDir),
        ]);
        ours = a === b;
      } catch {
        /* target may be broken; keep path comparison */
      }
      return { exists: true, type: "symlink", target, ours };
    }

    return {
      exists: true,
      type: st.isDirectory() ? "dir" : "file",
      ours: false,
    };
  }

  function toTargetStatus(
    def: (typeof TARGET_DEFS)[number],
    dest: string,
    inspected: Inspected,
  ): LinkTargetStatus {
    return {
      id: def.id,
      label: def.label,
      relativeDir: def.relativeDir,
      path: dest,
      exists: inspected.exists,
      type: inspected.type,
      target: inspected.target,
      ours: inspected.ours,
      linked: Boolean(
        inspected.exists && inspected.type === "symlink" && inspected.ours,
      ),
    };
  }

  async function inspectProject(
    projectPath: string,
    skillDir: string,
  ): Promise<ProjectLinkStatus> {
    let missing = false;
    try {
      const st = await lstat(projectPath);
      missing = !st.isDirectory() && !st.isSymbolicLink();
      if (st.isSymbolicLink()) {
        const real = await realpath(projectPath).catch(() => null);
        missing = !real;
      }
    } catch {
      missing = true;
    }

    const targets: LinkTargetStatus[] = [];
    for (const def of TARGET_DEFS) {
      const dest = path.join(projectPath, def.relativeDir, path.basename(skillDir));
      const inspected = missing
        ? { exists: false }
        : await inspectDest(dest, skillDir);
      targets.push(toTargetStatus(def, dest, inspected));
    }

    return {
      projectPath,
      projectName: path.basename(projectPath) || projectPath,
      missing,
      targets,
    };
  }

  async function requireProjectDir(rawPath: string): Promise<string> {
    const projectPath = expandPath(rawPath);
    try {
      const st = await lstat(projectPath);
      if (st.isSymbolicLink()) {
        const real = await realpath(projectPath);
        const rst = await lstat(real);
        if (!rst.isDirectory()) {
          throw linkError("That path is not a folder.");
        }
        return real;
      }
      if (!st.isDirectory()) throw linkError("That path is not a folder.");
      return projectPath;
    } catch (e) {
      if (isLinkError(e)) throw e;
      if ((e as NodeJS.ErrnoException).code === "ENOENT") {
        throw linkError(
          "That folder does not exist. Check the path and try again.",
        );
      }
      throw e;
    }
  }

  async function applyLink(
    dest: string,
    skillDir: string,
    id: TargetId,
  ): Promise<TargetResult> {
    try {
      const inspected = await inspectDest(dest, skillDir);
      if (inspected.exists && inspected.type === "symlink" && inspected.ours) {
        return { id, status: "already", path: dest };
      }
      if (inspected.exists && inspected.type !== "symlink") {
        const kind = inspected.type === "dir" ? "folder" : "file";
        return {
          id,
          status: "error",
          path: dest,
          error: `A real ${kind} already exists at ${dest}. Remove it before linking.`,
        };
      }
      await mkdir(path.dirname(dest), { recursive: true });
      if (inspected.exists && inspected.type === "symlink") {
        await unlink(dest);
        await symlink(skillDir, dest);
        return { id, status: "replaced", path: dest };
      }
      await symlink(skillDir, dest);
      return { id, status: "created", path: dest };
    } catch (e) {
      return {
        id,
        status: "error",
        path: dest,
        error: e instanceof Error ? e.message : "Unable to create symlink.",
      };
    }
  }

  async function applyUnlink(
    dest: string,
    skillDir: string,
    id: TargetId,
  ): Promise<TargetResult> {
    try {
      const inspected = await inspectDest(dest, skillDir);
      if (!inspected.exists) {
        return { id, status: "skipped", path: dest };
      }
      if (inspected.type !== "symlink") {
        const kind = inspected.type === "dir" ? "folder" : "file";
        return {
          id,
          status: "error",
          path: dest,
          error: `A real ${kind} exists at ${dest}. It was left untouched.`,
        };
      }
      await unlink(dest);
      return { id, status: "removed", path: dest };
    } catch (e) {
      return {
        id,
        status: "error",
        path: dest,
        error: e instanceof Error ? e.message : "Unable to remove symlink.",
      };
    }
  }

  const manager = {
    storePath,
    skillsRoot,

    async listProjects(): Promise<{
      projects: ProjectRecord[];
      lastProjectPath: string | null;
      home: string;
    }> {
      const store = await loadStore();
      return {
        projects: store.projects,
        lastProjectPath: store.lastProjectPath,
        home: homedir(),
      };
    },

    async addProject(rawPath: string): Promise<{
      project: ProjectRecord;
      projects: ProjectRecord[];
      lastProjectPath: string | null;
      home: string;
    }> {
      const projectPath = await requireProjectDir(rawPath);
      const store = await rememberProject(projectPath);
      const project = store.projects[0]!;
      return {
        project,
        projects: store.projects,
        lastProjectPath: store.lastProjectPath,
        home: homedir(),
      };
    },

    async removeProject(rawPath: string): Promise<{
      projects: ProjectRecord[];
      lastProjectPath: string | null;
      home: string;
    }> {
      const projectPath = expandPath(rawPath);
      const store = await loadStore();
      store.projects = store.projects.filter((p) => p.path !== projectPath);
      if (store.lastProjectPath === projectPath) {
        store.lastProjectPath = store.projects[0]?.path ?? null;
      }
      await saveStore(store);
      return {
        projects: store.projects,
        lastProjectPath: store.lastProjectPath,
        home: homedir(),
      };
    },

    async browse(rawPath?: string | null): Promise<BrowseResult> {
      const home = homedir();
      const dir = rawPath && rawPath.trim() ? expandPath(rawPath) : home;
      let st;
      try {
        st = await lstat(dir);
      } catch {
        throw linkError("That folder does not exist. Check the path and try again.");
      }
      const resolved = st.isSymbolicLink() ? await realpath(dir) : dir;
      const rst = await lstat(resolved);
      if (!rst.isDirectory()) throw linkError("That path is not a folder.");

      let entries;
      try {
        entries = await readdir(resolved, { withFileTypes: true });
      } catch {
        throw linkError("Unable to read that folder.");
      }

      const dirs: BrowseEntry[] = [];
      for (const entry of entries) {
        if (SKIP_BROWSE.has(entry.name) || entry.name.startsWith(".")) continue;
        const full = path.join(resolved, entry.name);
        if (entry.isDirectory()) {
          dirs.push({ name: entry.name, path: full });
        } else if (entry.isSymbolicLink()) {
          try {
            const s = await lstat(await realpath(full));
            if (s.isDirectory()) dirs.push({ name: entry.name, path: full });
          } catch {
            /* broken */
          }
        }
      }
      dirs.sort((a, b) => a.name.localeCompare(b.name));

      const parent = path.dirname(resolved);
      return {
        path: resolved,
        parent: parent !== resolved ? parent : null,
        home,
        entries: dirs,
      };
    },

    async getSkillLinks(id: string): Promise<SkillLinks> {
      const skillDir = resolveSkillDir(id);
      const store = await loadStore();
      const projects: ProjectLinkStatus[] = [];
      for (const record of store.projects) {
        projects.push(await inspectProject(record.path, skillDir));
      }
      return { skillId: id, skillDir, projects };
    },

    async linkSkill(
      id: string,
      rawProjectPath: string,
      targets: TargetId[],
    ): Promise<MutateResult> {
      const skillDir = resolveSkillDir(id);
      const projectPath = await requireProjectDir(rawProjectPath);
      const results: TargetResult[] = [];
      for (const targetId of targets) {
        const def = TARGET_DEFS.find((t) => t.id === targetId)!;
        const dest = path.join(projectPath, def.relativeDir, id);
        results.push(await applyLink(dest, skillDir, targetId));
      }
      await rememberProject(projectPath);
      const links = await manager.getSkillLinks(id);
      const ok = results.some((r) => r.status !== "error");
      return { ok, results, links };
    },

    async unlinkSkill(
      id: string,
      rawProjectPath: string,
      targets: TargetId[],
    ): Promise<MutateResult> {
      const skillDir = resolveSkillDir(id);
      const projectPath = expandPath(rawProjectPath);
      const results: TargetResult[] = [];
      for (const targetId of targets) {
        const def = TARGET_DEFS.find((t) => t.id === targetId)!;
        const dest = path.join(projectPath, def.relativeDir, id);
        results.push(await applyUnlink(dest, skillDir, targetId));
      }
      if (existsSync(projectPath)) {
        await rememberProject(projectPath);
      }
      const links = await manager.getSkillLinks(id);
      const ok = results.some((r) => r.status !== "error");
      return { ok, results, links };
    },
  };

  return manager;
}

export type LinkManager = ReturnType<typeof createLinkManager>;
