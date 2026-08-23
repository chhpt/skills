import { Fragment, useEffect, useState } from "react";
import { fetchSkillLinks } from "../api";
import type { SkillDetail, SkillLinksResponse } from "../types";
import { FileTreePanel } from "./FileTree";
import { LinkDialog } from "./LinkDialog";
import { MarkdownView } from "./MarkdownView";

type Tab = "overview" | "skillmd" | "files";

type Props = {
  skill: SkillDetail;
};

export function SkillDetailView({ skill }: Props) {
  const [tab, setTab] = useState<Tab>("skillmd");
  const [showRaw, setShowRaw] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [links, setLinks] = useState<SkillLinksResponse | null>(null);
  const frontmatterRows = collectFrontmatterRows(skill.frontmatter);
  const linkedProjects =
    links?.projects.filter((p) => p.targets.some((t) => t.linked)) ?? [];

  useEffect(() => {
    setLinkOpen(false);
  }, [skill.id]);

  useEffect(() => {
    let cancelled = false;
    setLinks(null);
    void fetchSkillLinks(skill.id)
      .then((data) => {
        if (!cancelled) setLinks(data);
      })
      .catch(() => {
        if (!cancelled) setLinks(null);
      });
    return () => {
      cancelled = true;
    };
  }, [skill.id]);

  return (
    <div className="skill-detail">
      <div className="detail-sticky">
        <header className="detail-header">
          <div className="detail-heading">
            <h2>{skill.name}</h2>
            <div className="meta-chips">
              {skill.version && <span className="chip">v{skill.version}</span>}
              {skill.license && (
                <span className="chip neutral" title={skill.license}>
                  license
                </span>
              )}
              {skill.hasScripts && <span className="chip">scripts</span>}
              {skill.hasReferences && <span className="chip">references</span>}
              {skill.hasAssets && <span className="chip">assets</span>}
              <span className="chip neutral">{skill.fileCount} files</span>
              {linkedProjects.length > 0 && (
                <span className="chip">
                  {linkedProjects.length === 1
                    ? "1 project"
                    : `${linkedProjects.length} projects`}
                </span>
              )}
            </div>
            {skill.id !== skill.name && <code className="id-code">{skill.id}</code>}
          </div>
          <div className="detail-side">
            <button
              type="button"
              className="btn small"
              aria-haspopup="dialog"
              aria-expanded={linkOpen}
              onClick={() => setLinkOpen(true)}
            >
              Link to project
            </button>
          </div>
        </header>

        <nav className="tabs" role="tablist">
          {(
            [
              ["overview", "Overview"],
              ["skillmd", "SKILL.md"],
              ["files", "Files"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`tab ${tab === id ? "active" : ""}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      <div className="tab-panel" role="tabpanel">
        {tab === "overview" && (
          <div className="overview">
            <section>
              <h3>Description</h3>
              <p className="description-text">
                {skill.description || "No description in frontmatter."}
              </p>
            </section>

            {frontmatterRows.length > 0 && (
              <section>
                <h3>Frontmatter</h3>
                <dl className="meta-grid">
                  {frontmatterRows.map((row) => (
                    <Fragment key={row.id}>
                      <dt>{row.label}</dt>
                      <dd>
                        <FrontmatterValue value={row.value} />
                      </dd>
                    </Fragment>
                  ))}
                </dl>
              </section>
            )}

            <section>
              <h3>Project links</h3>
              {links === null ? (
                <p className="muted">Checking project links…</p>
              ) : linkedProjects.length === 0 ? (
                <div className="link-empty">
                  <p className="description-text">
                    Not linked into any saved project yet. Create a symlink in{" "}
                    <code>.claude/skills</code> and <code>.agents/skills</code>{" "}
                    so Claude Code and Codex can load this skill.
                  </p>
                  <button
                    type="button"
                    className="btn small primary"
                    aria-haspopup="dialog"
                    aria-expanded={linkOpen}
                    onClick={() => setLinkOpen(true)}
                  >
                    Link to project
                  </button>
                </div>
              ) : (
                <ul className="linked-projects">
                  {linkedProjects.map((p) => (
                    <li key={p.projectPath}>
                      <div className="linked-project-copy">
                        <strong>{p.projectName}</strong>
                        <code title={p.projectPath}>
                          {shortenPath(p.projectPath)}
                        </code>
                      </div>
                      <span className="skill-badges">
                        {p.targets
                          .filter((t) => t.linked)
                          .map((t) => (
                            <span key={t.id} className="chip">
                              {t.relativeDir}
                            </span>
                          ))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3>At a glance</h3>
              <ul className="metric-row">
                <li className="metric">
                  <span className="metric-value">{skill.fileCount}</span>
                  <span className="metric-label">files</span>
                </li>
                <li className="metric">
                  <span className="metric-value">
                    {[skill.hasScripts, skill.hasReferences, skill.hasAssets].filter(Boolean)
                      .length || "—"}
                  </span>
                  <span className="metric-label">bundles</span>
                </li>
                <li className="metric">
                  <span className="metric-value">{skill.version || "—"}</span>
                  <span className="metric-label">version</span>
                </li>
              </ul>
            </section>

            <section>
              <h3>Metadata</h3>
              <dl className="meta-grid">
                <dt>Directory</dt>
                <dd>
                  <code>{skill.id}</code>
                </dd>
                <dt>Files</dt>
                <dd>{skill.fileCount}</dd>
                <dt>SKILL.md mtime</dt>
                <dd>{formatDate(skill.mtime)}</dd>
                {skill.license && (
                  <>
                    <dt>License</dt>
                    <dd>{skill.license}</dd>
                  </>
                )}
                {skill.version && (
                  <>
                    <dt>Version</dt>
                    <dd>{skill.version}</dd>
                  </>
                )}
                <dt>Contents</dt>
                <dd>
                  {[
                    skill.hasScripts && "scripts",
                    skill.hasReferences && "references",
                    skill.hasAssets && "assets",
                  ]
                    .filter(Boolean)
                    .join(" · ") || "SKILL.md only"}
                </dd>
              </dl>
            </section>
          </div>
        )}

        {tab === "skillmd" && (
          <div className={`skillmd${showRaw ? " skillmd-raw" : ""}`}>
            <div className="panel-toolbar">
              <button
                type="button"
                className={`btn small ${!showRaw ? "active" : "ghost"}`}
                onClick={() => setShowRaw(false)}
              >
                Rendered
              </button>
              <button
                type="button"
                className={`btn small ${showRaw ? "active" : "ghost"}`}
                onClick={() => setShowRaw(true)}
              >
                Raw
              </button>
            </div>
            {showRaw ? (
              <pre className="code-block raw-md">{skill.raw}</pre>
            ) : (
              <MarkdownView source={skill.body} />
            )}
          </div>
        )}

        {tab === "files" && <FileTreePanel skillId={skill.id} tree={skill.tree} />}
      </div>

      <LinkDialog
        skillId={skill.id}
        skillName={skill.name}
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        links={links}
        onLinksChange={setLinks}
      />
    </div>
  );
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function shortenPath(p: string): string {
  const m = p.match(/^\/Users\/[^/]+(\/.*)?$/);
  if (m) return `~${m[1] ?? ""}`;
  return p;
}

type FrontmatterRow = {
  id: string;
  label: string;
  value: unknown;
};

const FRONTMATTER_LABELS: Record<string, string> = {
  name: "Name",
  description: "Description",
  license: "License",
  version: "Version",
  metadata: "Metadata",
  model: "Model",
  created: "Created",
  modified: "Modified",
  reviewed: "Reviewed",
  "short-description": "Short description",
  emoji: "Emoji",
  requires: "Requires",
  bins: "Binaries",
};

function humanizeFrontmatterKey(key: string): string {
  if (FRONTMATTER_LABELS[key]) return FRONTMATTER_LABELS[key];
  return key
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function coerceFrontmatterValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return value;
    }
  }
  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function collectFrontmatterRows(
  data: Record<string, unknown>,
  path: string[] = [],
): FrontmatterRow[] {
  const rows: FrontmatterRow[] = [];
  for (const [key, raw] of Object.entries(data)) {
    // Name, description, license, and version already have Overview surfaces.
    if (
      path.length === 0 &&
      (key === "name" || key === "description" || key === "license" || key === "version")
    ) {
      continue;
    }
    const value = coerceFrontmatterValue(raw);
    const nextPath = [...path, key];
    if (isPlainObject(value)) {
      if (Object.keys(value).length === 0) continue;
      rows.push(...collectFrontmatterRows(value, nextPath));
      continue;
    }
    const labelPath = nextPath[0] === "metadata" ? nextPath.slice(1) : nextPath;
    const parts = labelPath.length > 0 ? labelPath : nextPath;
    rows.push({
      id: nextPath.join("."),
      label: parts.map(humanizeFrontmatterKey).join(" · "),
      value,
    });
  }
  return rows;
}

function formatFrontmatterDate(text: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}(?:[T\s].*)?$/.test(text)) return null;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return date.toLocaleDateString(undefined, { timeZone: "UTC" });
  }
  return date.toLocaleString();
}

function FrontmatterValue({ value }: { value: unknown }) {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    const items = value.map((item) =>
      item == null ? "—" : typeof item === "string" ? item : String(item),
    );
    const useChips = items.length > 0 && items.every((item) => item.length <= 28);
    if (useChips) {
      return (
        <span className="value-chips">
          {items.map((item, index) => (
            <span key={`${item}-${index}`} className="chip neutral">
              {item}
            </span>
          ))}
        </span>
      );
    }
    return items.join(" · ");
  }
  const text = String(value);
  return formatFrontmatterDate(text) ?? text;
}
