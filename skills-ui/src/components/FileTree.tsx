import { useEffect, useState } from "react";
import { fetchSkillFile } from "../api";
import type { FileNode } from "../types";
import { MarkdownView } from "./MarkdownView";

type Props = {
  skillId: string;
  tree: FileNode[];
};

export function FileTreePanel({ skillId, tree }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState<string | null>(null);
  const [binary, setBinary] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [size, setSize] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelected(null);
    setContent(null);
    setError(null);
  }, [skillId]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchSkillFile(skillId, selected)
      .then((res) => {
        if (cancelled) return;
        setBinary(res.binary);
        setTruncated(Boolean(res.truncated));
        setSize(res.size);
        setContent(res.content);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(
            e instanceof Error
              ? e.message
              : "Unable to open this file. Select another or try again.",
          );
          setContent(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [skillId, selected]);

  return (
    <div className="files-layout">
      <div className="file-tree">
        {tree.length === 0 ? (
          <p className="muted">This skill has no project files to browse.</p>
        ) : (
          <ul>
            {tree.map((node) => (
              <TreeNode
                key={node.path}
                node={node}
                depth={0}
                selected={selected}
                onSelect={setSelected}
              />
            ))}
          </ul>
        )}
      </div>
      <div className="file-preview">
        {!selected && (
          <p className="muted">Select a file to preview its contents.</p>
        )}
        {selected && loading && <p className="muted">Loading…</p>}
        {selected && error && <p className="error-text">{error}</p>}
        {selected && !loading && !error && binary && (
          <p className="muted">
            Binary file ({formatSize(size)}) — preview not supported.
          </p>
        )}
        {selected && !loading && !error && !binary && content !== null && (
          <>
            <div className="panel-toolbar">
              <code className="file-path">{selected}</code>
              <span className="muted">{formatSize(size)}</span>
              {truncated && <span className="chip warn">truncated</span>}
            </div>
            {selected.endsWith(".md") ? (
              <MarkdownView source={content} />
            ) : (
              <pre className="code-block">{content}</pre>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function TreeNode({
  node,
  depth,
  selected,
  onSelect,
}: {
  node: FileNode;
  depth: number;
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const [open, setOpen] = useState(depth < 2);

  if (node.type === "dir") {
    return (
      <li className="tree-dir">
        <button
          type="button"
          className="tree-row dir"
          style={{ paddingInlineStart: 8 + depth * 14 }}
          onClick={() => setOpen((o) => !o)}
          title={node.path}
        >
          <span className="tree-caret">{open ? "▼" : "▶"}</span>
          <span className="tree-name">{node.name}/</span>
        </button>
        {open && node.children && (
          <ul>
            {node.children.map((child) => (
              <TreeNode
                key={child.path}
                node={child}
                depth={depth + 1}
                selected={selected}
                onSelect={onSelect}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <li>
      <button
        type="button"
        className={`tree-row file ${selected === node.path ? "active" : ""}`}
        style={{ paddingInlineStart: 8 + depth * 14 }}
        onClick={() => onSelect(node.path)}
        title={node.path}
      >
        <span className="tree-caret file-icon">·</span>
        <span className="tree-name">{node.name}</span>
      </button>
    </li>
  );
}

function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
