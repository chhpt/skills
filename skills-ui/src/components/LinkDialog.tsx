import { useEffect, useRef, useState } from "react";
import {
  addProject,
  browseDir,
  fetchProjects,
  linkSkill,
  removeProject,
  unlinkSkill,
} from "../api";
import type {
  BrowseResponse,
  LinkTargetStatus,
  MutateLinksResponse,
  ProjectRecord,
  SkillLinksResponse,
  TargetId,
} from "../types";

const LOCATIONS: {
  id: TargetId;
  label: string;
  hint: string;
  relativeDir: string;
}[] = [
  {
    id: "claude",
    label: "Claude",
    hint: "Claude Code",
    relativeDir: ".claude/skills",
  },
  {
    id: "agents",
    label: "Agents",
    hint: "Codex / agents",
    relativeDir: ".agents/skills",
  },
];

type Props = {
  skillId: string;
  skillName: string;
  open: boolean;
  onClose: () => void;
  links: SkillLinksResponse | null;
  onLinksChange: (links: SkillLinksResponse) => void;
};

export function LinkDialog({
  skillId,
  skillName,
  open,
  onClose,
  links,
  onLinksChange,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pathInput, setPathInput] = useState("");
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [home, setHome] = useState("");
  const [browse, setBrowse] = useState<BrowseResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      setBrowse(null);
      setError(null);
      setNotice(null);
      setBusy(null);
      return;
    }
    let cancelled = false;
    setError(null);
    setNotice(null);
    void fetchProjects()
      .then((data) => {
        if (cancelled) return;
        setProjects(data.projects);
        setHome(data.home);
        const initial = data.lastProjectPath ?? data.projects[0]?.path ?? null;
        if (initial) {
          setSelectedPath(initial);
          setPathInput(initial);
        } else {
          setSelectedPath(null);
          setPathInput(data.home);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Unable to load projects");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, skillId]);

  const selectedStatus = links?.projects.find(
    (p) => p.projectPath === selectedPath,
  );

  const applyProjects = (data: {
    projects: ProjectRecord[];
    lastProjectPath: string | null;
    home: string;
  }) => {
    setProjects(data.projects);
    setHome(data.home);
    if (data.lastProjectPath) {
      setSelectedPath(data.lastProjectPath);
      setPathInput(data.lastProjectPath);
    }
  };

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  const handleMutate = (res: MutateLinksResponse) => {
    onLinksChange(res.links);
    const failed = res.results.filter((r) => r.status === "error");
    if (failed.length === res.results.length && failed[0]?.error) {
      setError(failed[0].error);
      setNotice(null);
      return;
    }
    if (failed[0]?.error) setError(failed[0].error);
    setNotice(summarizeResults(res.results));
  };

  const onUsePath = (raw: string) =>
    run("project", async () => {
      const data = await addProject(raw);
      applyProjects(data);
      setBrowse(null);
    });

  const onForget = (projectPath: string) =>
    run("project", async () => {
      const data = await removeProject(projectPath);
      setProjects(data.projects);
      setHome(data.home);
      if (selectedPath === projectPath) {
        const next = data.lastProjectPath ?? data.projects[0]?.path ?? null;
        setSelectedPath(next);
        setPathInput(next ?? data.home);
      }
    });

  const onBrowse = (dir?: string) =>
    run("browse", async () => {
      const data = await browseDir(dir ?? (pathInput || undefined));
      setBrowse(data);
      setPathInput(data.path);
    });

  const onLink = (targets: TargetId[]) => {
    if (!selectedPath) {
      setError("Choose a project folder first.");
      return;
    }
    return run(targets.length > 1 ? "both" : targets[0]!, async () => {
      handleMutate(await linkSkill(skillId, selectedPath, targets));
    });
  };

  const onUnlink = (targets: TargetId[]) => {
    if (!selectedPath) return;
    return run(targets.length > 1 ? "both" : targets[0]!, async () => {
      handleMutate(await unlinkSkill(skillId, selectedPath, targets));
    });
  };

  const bothLinked =
    LOCATIONS.every((loc) => targetStatus(selectedStatus, loc.id)?.linked) &&
    Boolean(selectedPath);
  const anyLinked = LOCATIONS.some(
    (loc) => targetStatus(selectedStatus, loc.id)?.linked,
  );

  return (
    <dialog
      ref={dialogRef}
      className="project-dialog"
      aria-labelledby="link-dialog-title"
      onClose={onClose}
    >
      <div className="dialog-header">
        <div>
          <p className="detail-kicker">Project link</p>
          <h3 id="link-dialog-title">Link {skillName} to a project</h3>
        </div>
        <button
          type="button"
          className="dialog-close"
          aria-label="Close"
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <p className="dialog-lead">
        Creates a symlink named <code>{skillId}</code> in the project&apos;s{" "}
        <code>.claude/skills</code> and <code>.agents/skills</code> folders.
      </p>

      <div className="dialog-group">
        <label className="field-label" htmlFor="project-path">
          Project folder
        </label>
        <div className="path-row">
          <input
            id="project-path"
            type="text"
            value={pathInput}
            autoComplete="off"
            spellCheck={false}
            placeholder="/Users/you/Desktop/my-app"
            onChange={(e) => setPathInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void onUsePath(pathInput);
              }
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={() => void onUsePath(pathInput)}
            disabled={Boolean(busy) || !pathInput.trim()}
          >
            Use folder
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => void onBrowse()}
            disabled={Boolean(busy)}
          >
            Browse
          </button>
        </div>
      </div>

      {browse && (
        <div className="browse-panel" aria-label="Folder browser">
          <div className="browse-toolbar">
            <button
              type="button"
              className="btn small ghost"
              disabled={!browse.parent || Boolean(busy)}
              onClick={() => browse.parent && void onBrowse(browse.parent)}
            >
              Up
            </button>
            <button
              type="button"
              className="btn small ghost"
              disabled={Boolean(busy)}
              onClick={() => void onBrowse(browse.home)}
            >
              Home
            </button>
            <code className="browse-path" title={browse.path}>
              {displayPath(browse.path, home || browse.home)}
            </code>
            <button
              type="button"
              className="btn small"
              disabled={Boolean(busy)}
              onClick={() => void onUsePath(browse.path)}
            >
              Use this folder
            </button>
          </div>
          <ul className="browse-list">
            {browse.entries.length === 0 && (
              <li className="muted">This folder has no subfolders.</li>
            )}
            {browse.entries.map((entry) => (
              <li key={entry.path}>
                <button
                  type="button"
                  className="browse-item"
                  onClick={() => void onBrowse(entry.path)}
                  disabled={Boolean(busy)}
                >
                  {entry.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!browse && (
        <div className="dialog-group">
          <div className="field-label">Recent projects</div>
          {projects.length === 0 ? (
            <p className="muted dialog-hint">
              No recent projects. Enter a folder path, then choose Use folder.
            </p>
          ) : (
            <ul className="recent-list">
              {projects.map((p) => (
                <li key={p.path}>
                  <button
                    type="button"
                    className={`recent-chip ${selectedPath === p.path ? "active" : ""}`}
                    onClick={() => {
                      setSelectedPath(p.path);
                      setPathInput(p.path);
                    }}
                    title={p.path}
                  >
                    <span className="recent-name">{p.name}</span>
                    <span className="recent-path">
                      {displayPath(p.path, home)}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="recent-forget"
                    aria-label={`Forget ${p.name}`}
                    onClick={() => void onForget(p.path)}
                    disabled={Boolean(busy)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="dialog-group">
        <div className="field-label">Locations</div>
        {!selectedPath ? (
          <p className="muted dialog-hint">Choose a project folder first.</p>
        ) : (
          <ul className="location-list">
            {LOCATIONS.map((loc) => {
              const status = targetStatus(selectedStatus, loc.id);
              const dest =
                status?.path ??
                `${selectedPath}/${loc.relativeDir}/${skillId}`;
              const linked = Boolean(status?.linked);
              const occupied =
                Boolean(status?.exists) &&
                !linked &&
                status?.type !== "symlink";
              const foreign = Boolean(
                status?.exists && status.type === "symlink" && !status.ours,
              );
              return (
                <li key={loc.id} className="location-card">
                  <div className="location-copy">
                    <div className="location-title">
                      <strong>{loc.label}</strong>
                      <span className="muted">{loc.hint}</span>
                    </div>
                    <code className="location-path" title={dest}>
                      {displayPath(dest, home)}
                    </code>
                    {linked && <p className="location-state ok">Linked</p>}
                    {occupied && (
                      <p className="location-state warn">
                        A real {status?.type === "dir" ? "folder" : "file"} is
                        already there. Remove it before linking.
                      </p>
                    )}
                    {foreign && (
                      <p className="location-state warn">
                        Points at a different folder. Link will replace that
                        symlink.
                      </p>
                    )}
                    {!status?.exists && !linked && (
                      <p className="location-state muted">Not linked</p>
                    )}
                  </div>
                  <div className="location-actions">
                    {linked ? (
                      <button
                        type="button"
                        className="btn small"
                        disabled={Boolean(busy)}
                        onClick={() => void onUnlink([loc.id])}
                      >
                        {busy === loc.id ? "Removing…" : "Remove link"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn small primary"
                        disabled={Boolean(busy) || occupied}
                        onClick={() => void onLink([loc.id])}
                      >
                        {busy === loc.id ? "Linking…" : "Link"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {error && (
        <p className="dialog-feedback error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="dialog-feedback ok" role="status">
          {notice}
        </p>
      )}

      <div className="dialog-footer">
        <button type="button" className="btn ghost" onClick={onClose}>
          Close
        </button>
        {selectedPath && anyLinked && (
          <button
            type="button"
            className="btn"
            disabled={Boolean(busy)}
            onClick={() => void onUnlink(["claude", "agents"])}
          >
            {busy === "both" ? "Removing…" : "Remove both"}
          </button>
        )}
        <button
          type="button"
          className="btn primary"
          disabled={!selectedPath || Boolean(busy) || bothLinked}
          onClick={() => void onLink(["claude", "agents"])}
        >
          {busy === "both" ? "Linking…" : bothLinked ? "Linked both" : "Link both"}
        </button>
      </div>
    </dialog>
  );
}

function targetStatus(
  project: SkillLinksResponse["projects"][number] | undefined,
  id: TargetId,
): LinkTargetStatus | undefined {
  return project?.targets.find((t) => t.id === id);
}

function displayPath(p: string, home: string): string {
  if (home && p === home) return "~";
  if (home && p.startsWith(`${home}/`)) return `~${p.slice(home.length)}`;
  return p;
}

function summarizeResults(results: MutateLinksResponse["results"]): string {
  const names = (ids: TargetId[]) =>
    ids
      .map((id) => (id === "claude" ? ".claude/skills" : ".agents/skills"))
      .join(" and ");

  const created = results.filter(
    (r) => r.status === "created" || r.status === "replaced",
  );
  const removed = results.filter((r) => r.status === "removed");
  const already = results.filter((r) => r.status === "already");
  if (created.length) {
    return `Linked into ${names(created.map((r) => r.id))}.`;
  }
  if (removed.length) {
    return `Removed the symlink from ${names(removed.map((r) => r.id))}.`;
  }
  if (already.length) return "Already linked.";
  return "Done.";
}
