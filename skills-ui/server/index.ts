import { readdir, readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT ?? 8787);
const SKILLS_ROOT = path.resolve(
  process.env.SKILLS_ROOT ?? path.join(__dirname, "../../skills"),
);
const DIST_DIR = path.join(__dirname, "../dist");
const SKILL_GROUPS_FILE = path.resolve(
  process.env.SKILL_GROUPS_FILE ?? path.join(__dirname, "../skill-groups.json"),
);

type SkillGroups = {
  updatedAt: string;
  categories: SkillCategory[];
  skills: Record<string, string>;
};

// Cached by file mtime so edits / re-classification are picked up without a restart.
let groupsCache: { mtimeMs: number; groups: SkillGroups } | null = null;

async function loadSkillGroups(): Promise<SkillGroups> {
  const empty: SkillGroups = { updatedAt: "", categories: [], skills: {} };
  let mtimeMs: number;
  try {
    mtimeMs = (await stat(SKILL_GROUPS_FILE)).mtimeMs;
  } catch {
    return empty;
  }
  if (groupsCache && groupsCache.mtimeMs === mtimeMs) return groupsCache.groups;
  try {
    const groups = JSON.parse(
      await readFile(SKILL_GROUPS_FILE, "utf8"),
    ) as SkillGroups;
    groupsCache = { mtimeMs, groups };
    return groups;
  } catch (e) {
    console.error("Failed to parse skill groups file:", SKILL_GROUPS_FILE, e);
    return empty;
  }
}

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "__pycache__",
  ".DS_Store",
  "dist",
  ".venv",
  "venv",
]);

const TEXT_EXTENSIONS = new Set([
  ".md",
  ".txt",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".yml",
  ".yaml",
  ".py",
  ".sh",
  ".bash",
  ".zsh",
  ".css",
  ".html",
  ".htm",
  ".xml",
  ".svg",
  ".toml",
  ".ini",
  ".cfg",
  ".env",
  ".gitignore",
  ".dockerignore",
  ".lock",
  ".csv",
  ".tsv",
  ".sql",
  ".rs",
  ".go",
  ".java",
  ".rb",
  ".php",
  ".r",
  ".dot",
  ".graphql",
  ".proto",
]);

export type FileNode = {
  name: string;
  path: string;
  type: "file" | "dir";
  children?: FileNode[];
};

export type SkillCategory = {
  id: string;
  label: string;
};

export type SkillSummary = {
  id: string;
  name: string;
  description: string;
  category: string | null;
  license?: string;
  version?: string;
  hasScripts: boolean;
  hasReferences: boolean;
  hasAssets: boolean;
  fileCount: number;
  mtime: string;
};

export type SkillDetail = SkillSummary & {
  frontmatter: Record<string, unknown>;
  body: string;
  raw: string;
  tree: FileNode[];
};

type ParsedSkillMd = {
  frontmatter: Record<string, unknown>;
  body: string;
  raw: string;
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function error(message: string, status: number): Response {
  return json({ error: message }, status);
}

/** Simple YAML-ish frontmatter: supports single-line keys and quoted strings. */
function parseFrontmatter(raw: string): ParsedSkillMd {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { frontmatter: {}, body: raw, raw };
  }

  const fmBlock = match[1];
  const body = match[2] ?? "";
  const frontmatter: Record<string, unknown> = {};

  const lines = fmBlock.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.trimStart().startsWith("#")) {
      i++;
      continue;
    }

    // Nested object start: key:
    const objMatch = line.match(/^([A-Za-z0-9_-]+):\s*$/);
    if (objMatch && i + 1 < lines.length && /^\s+/.test(lines[i + 1] ?? "")) {
      const key = objMatch[1];
      const nested: Record<string, unknown> = {};
      i++;
      while (i < lines.length && /^\s+/.test(lines[i] ?? "")) {
        const nestedLine = lines[i]!.trim();
        const nm = nestedLine.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
        if (nm) {
          nested[nm[1]] = unquote(nm[2] ?? "");
        }
        i++;
      }
      frontmatter[key] = nested;
      continue;
    }

    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (kv) {
      const key = kv[1];
      const value = kv[2] ?? "";
      // YAML block scalar (e.g. `description: >-` / `description: |`): fold the
      // following indented lines into one value instead of matching the marker.
      if (/^(>|-?|\|)[-+]?\s*$/.test(value.trim())) {
        const bodyLines: string[] = [];
        i++;
        while (i < lines.length && /^\s+/.test(lines[i] ?? "")) {
          const next = lines[i]!.trim();
          if (next) bodyLines.push(next);
          i++;
        }
        frontmatter[key] = bodyLines.join(" ");
        continue;
      }
      frontmatter[key] = unquote(value);
    }
    i++;
  }

  return { frontmatter, body, raw };
}

function unquote(value: string): string {
  const v = value.trim();
  if (
    (v.startsWith('"') && v.endsWith('"')) ||
    (v.startsWith("'") && v.endsWith("'"))
  ) {
    return v
      .slice(1, -1)
      .replace(/\\n/g, "\n")
      .replace(/\\"/g, '"')
      .replace(/\\'/g, "'");
  }
  return v;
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

function resolveSafeSkillPath(id: string): string | null {
  if (!isSafeId(id)) return null;
  const skillDir = path.resolve(SKILLS_ROOT, id);
  if (!skillDir.startsWith(SKILLS_ROOT + path.sep) && skillDir !== SKILLS_ROOT) {
    return null;
  }
  return skillDir;
}

function resolveSafeFilePath(skillDir: string, relPath: string): string | null {
  if (!relPath || relPath.includes("\0")) return null;
  const normalized = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "");
  if (path.isAbsolute(normalized) || normalized.startsWith("..")) return null;
  const full = path.resolve(skillDir, normalized);
  if (!full.startsWith(skillDir + path.sep) && full !== skillDir) return null;
  return full;
}

async function countFiles(dir: string): Promise<number> {
  let count = 0;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      count += await countFiles(full);
    } else if (entry.isFile()) {
      count++;
    } else if (entry.isSymbolicLink()) {
      try {
        const s = await stat(full);
        if (s.isFile()) count++;
        else if (s.isDirectory()) count += await countFiles(full);
      } catch {
        /* ignore broken links */
      }
    }
  }
  return count;
}

async function buildTree(dir: string, base = ""): Promise<FileNode[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const nodes: FileNode[] = [];
  const sorted = entries
    .filter((e) => !SKIP_DIRS.has(e.name) && !e.name.startsWith("."))
    .sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) {
        return a.isDirectory() ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });

  for (const entry of sorted) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      nodes.push({
        name: entry.name,
        path: rel,
        type: "dir",
        children: await buildTree(full, rel),
      });
    } else if (entry.isFile()) {
      nodes.push({ name: entry.name, path: rel, type: "file" });
    } else if (entry.isSymbolicLink()) {
      try {
        const s = await stat(full);
        if (s.isDirectory()) {
          nodes.push({
            name: entry.name,
            path: rel,
            type: "dir",
            children: await buildTree(full, rel),
          });
        } else if (s.isFile()) {
          nodes.push({ name: entry.name, path: rel, type: "file" });
        }
      } catch {
        /* skip */
      }
    }
  }
  return nodes;
}

async function loadSummary(id: string): Promise<SkillSummary | null> {
  const skillDir = resolveSafeSkillPath(id);
  if (!skillDir) return null;

  const skillMdPath = path.join(skillDir, "SKILL.md");
  if (!existsSync(skillMdPath)) return null;

  const raw = await readFile(skillMdPath, "utf8");
  const { frontmatter } = parseFrontmatter(raw);
  const st = await stat(skillMdPath);

  const name =
    typeof frontmatter.name === "string" && frontmatter.name
      ? frontmatter.name
      : id;
  const description =
    typeof frontmatter.description === "string"
      ? frontmatter.description
      : "";

  const groups = await loadSkillGroups();

  return {
    id,
    name,
    description,
    category: groups.skills[id] ?? null,
    license:
      typeof frontmatter.license === "string" ? frontmatter.license : undefined,
    version:
      typeof frontmatter.version === "string" ? frontmatter.version : undefined,
    hasScripts: existsSync(path.join(skillDir, "scripts")),
    hasReferences: existsSync(path.join(skillDir, "references")),
    hasAssets: existsSync(path.join(skillDir, "assets")),
    fileCount: await countFiles(skillDir),
    mtime: st.mtime.toISOString(),
  };
}

async function listSkills(): Promise<SkillSummary[]> {
  let entries;
  try {
    entries = await readdir(SKILLS_ROOT, { withFileTypes: true });
  } catch (e) {
    console.error("Failed to read SKILLS_ROOT:", SKILLS_ROOT, e);
    return [];
  }

  const skills: SkillSummary[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    if (entry.name.startsWith(".")) continue;

    const skillDir = path.join(SKILLS_ROOT, entry.name);
    if (!existsSync(path.join(skillDir, "SKILL.md"))) continue;

    const summary = await loadSummary(entry.name);
    if (summary) skills.push(summary);
  }

  skills.sort((a, b) => a.name.localeCompare(b.name));
  return skills;
}

async function loadDetail(id: string): Promise<SkillDetail | null> {
  const skillDir = resolveSafeSkillPath(id);
  if (!skillDir) return null;

  const skillMdPath = path.join(skillDir, "SKILL.md");
  if (!existsSync(skillMdPath)) return null;

  const raw = await readFile(skillMdPath, "utf8");
  const { frontmatter, body } = parseFrontmatter(raw);
  const summary = await loadSummary(id);
  if (!summary) return null;

  return {
    ...summary,
    frontmatter,
    body,
    raw,
    tree: await buildTree(skillDir),
  };
}

function isProbablyText(filePath: string, buf: Uint8Array): boolean {
  const ext = path.extname(filePath).toLowerCase();
  const base = path.basename(filePath);
  if (TEXT_EXTENSIONS.has(ext)) return true;
  if (!ext && (base === "Dockerfile" || base === "Makefile" || base === "LICENSE")) {
    return true;
  }
  // Null byte heuristic
  const sample = buf.subarray(0, Math.min(buf.length, 8000));
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0) return false;
  }
  return ext === "" || sample.length < 512_000;
}

async function handleApi(_req: Request, url: URL): Promise<Response> {
  // GET /api/skills
  if (url.pathname === "/api/skills") {
    const skills = await listSkills();
    const groups = await loadSkillGroups();
    return json({
      skills,
      categories: groups.categories,
      root: SKILLS_ROOT,
      count: skills.length,
    });
  }

  // GET /api/skills/:id/file?path=
  const fileMatch = url.pathname.match(/^\/api\/skills\/([^/]+)\/file$/);
  if (fileMatch) {
    const id = decodeURIComponent(fileMatch[1]!);
    const relPath = url.searchParams.get("path") ?? "";
    const skillDir = resolveSafeSkillPath(id);
    if (!skillDir) return error("Invalid skill id", 400);

    const full = resolveSafeFilePath(skillDir, relPath);
    if (!full) return error("Invalid path", 400);
    if (!existsSync(full)) return error("File not found", 404);

    const st = await stat(full);
    if (!st.isFile()) return error("Not a file", 400);

    const buf = new Uint8Array(await readFile(full));
    if (!isProbablyText(full, buf)) {
      return json({
        path: relPath,
        binary: true,
        size: st.size,
        content: null,
      });
    }

    if (st.size > 2_000_000) {
      return json({
        path: relPath,
        binary: false,
        size: st.size,
        truncated: true,
        content: new TextDecoder("utf-8", { fatal: false }).decode(
          buf.subarray(0, 200_000),
        ),
      });
    }

    return json({
      path: relPath,
      binary: false,
      size: st.size,
      truncated: false,
      content: new TextDecoder("utf-8", { fatal: false }).decode(buf),
    });
  }

  // GET /api/skills/:id
  const detailMatch = url.pathname.match(/^\/api\/skills\/([^/]+)$/);
  if (detailMatch) {
    const id = decodeURIComponent(detailMatch[1]!);
    if (!isSafeId(id)) return error("Invalid skill id", 400);
    const detail = await loadDetail(id);
    if (!detail) return error("Skill not found", 404);
    return json(detail);
  }

  return error("Not found", 404);
}

function contentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ico": "image/x-icon",
  };
  return map[ext] ?? "application/octet-stream";
}

async function serveStatic(url: URL): Promise<Response> {
  if (!existsSync(DIST_DIR)) {
    return new Response(
      "UI not built. Run `bun run build` or use `bun run dev` for development.",
      { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  }

  let rel = url.pathname === "/" ? "/index.html" : url.pathname;
  // prevent traversal
  rel = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, "");
  let filePath = path.join(DIST_DIR, rel);

  if (!filePath.startsWith(DIST_DIR)) {
    return new Response("Forbidden", { status: 403 });
  }

  if (!existsSync(filePath) || (await stat(filePath)).isDirectory()) {
    // SPA fallback
    filePath = path.join(DIST_DIR, "index.html");
  }

  const file = Bun.file(filePath);
  return new Response(file, {
    headers: { "Content-Type": contentType(filePath) },
  });
}

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    }

    if (url.pathname.startsWith("/api/")) {
      if (req.method !== "GET") {
        return error("Method not allowed", 405);
      }
      try {
        const res = await handleApi(req, url);
        res.headers.set("Access-Control-Allow-Origin", "*");
        return res;
      } catch (e) {
        console.error(e);
        return error(e instanceof Error ? e.message : "Internal error", 500);
      }
    }

    if (req.method === "GET" || req.method === "HEAD") {
      return serveStatic(url);
    }

    return error("Method not allowed", 405);
  },
});

console.log(`Skills API listening on http://localhost:${server.port}`);
console.log(`SKILLS_ROOT = ${SKILLS_ROOT}`);
