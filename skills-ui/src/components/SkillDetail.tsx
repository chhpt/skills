import { useState } from "react";
import type { SkillDetail } from "../types";
import { FileTreePanel } from "./FileTree";
import { MarkdownView } from "./MarkdownView";

type Tab = "overview" | "skillmd" | "files";

type Props = {
  skill: SkillDetail;
};

export function SkillDetailView({ skill }: Props) {
  const [tab, setTab] = useState<Tab>("skillmd");
  const [showRaw, setShowRaw] = useState(false);

  return (
    <div className="skill-detail">
      <header className="detail-header">
        <div>
          <p className="detail-kicker">Skill</p>
          <h2>{skill.name}</h2>
          {skill.id !== skill.name && <code className="id-code">{skill.id}</code>}
        </div>
        <div className="meta-chips">
          {skill.version && <span className="chip">v{skill.version}</span>}
          {skill.license && (
            <span className="chip neutral chip-ellipsis" title={skill.license}>
              {skill.license}
            </span>
          )}
          {skill.hasScripts && <span className="chip">scripts</span>}
          {skill.hasReferences && <span className="chip">references</span>}
          {skill.hasAssets && <span className="chip">assets</span>}
          <span className="chip neutral">{skill.fileCount} files</span>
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

      <div className="tab-panel" role="tabpanel">
        {tab === "overview" && (
          <div className="overview">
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
                  <span className="metric-label">extra folders</span>
                </li>
                <li className="metric">
                  <span className="metric-value">{skill.version || "—"}</span>
                  <span className="metric-label">version</span>
                </li>
              </ul>
            </section>

            <section>
              <h3>Description</h3>
              <p className="description-text">
                {skill.description || "No description in frontmatter."}
              </p>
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

            {Object.keys(skill.frontmatter).length > 0 && (
              <section>
                <h3>Frontmatter</h3>
                <pre className="code-block">
                  {JSON.stringify(skill.frontmatter, null, 2)}
                </pre>
              </section>
            )}
          </div>
        )}

        {tab === "skillmd" && (
          <div className="skillmd">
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
