import { useEffect, useState } from "react";
import type { SkillSummary } from "../types";

type Props = {
  skills: SkillSummary[];
  selectedId: string | null;
  query: string;
  onQueryChange: (q: string) => void;
  onSelect: (id: string) => void;
  loading: boolean;
  error: string | null;
  total: number;
};

export function Sidebar({
  skills,
  selectedId,
  query,
  onQueryChange,
  onSelect,
  loading,
  error,
  total,
}: Props) {
  // Entrance motion only after a list load completes — not on every filter keystroke
  const [enterAnim, setEnterAnim] = useState(false);

  useEffect(() => {
    if (loading || error) return;
    setEnterAnim(true);
    const t = window.setTimeout(() => setEnterAnim(false), 450);
    return () => window.clearTimeout(t);
  }, [loading, error]);

  const trimmed = query.trim();

  return (
    <aside className="sidebar">
      <div className="sidebar-label">Catalog</div>
      <div className="search-box">
        <label className="search-label" htmlFor="skill-search">
          Search
        </label>
        <input
          id="skill-search"
          type="search"
          placeholder="e.g. browser, comic, compress…"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          autoFocus
        />
      </div>

      {error && (
        <div className="banner error">
          <p className="banner-lead">Unable to load skills</p>
          <p>{error}</p>
          <p className="banner-hint">Check that the API is running, then use Refresh.</p>
        </div>
      )}

      {loading && <div className="banner muted">Scanning skills…</div>}

      {!loading && !error && skills.length === 0 && (
        <div className="banner muted">
          {total === 0 ? (
            <>
              <p className="banner-lead">No skills in this folder</p>
              <p>
                Point <code>SKILLS_ROOT</code> at a directory of skills, then Refresh.
              </p>
            </>
          ) : (
            <>
              <p className="banner-lead">No results for “{trimmed}”</p>
              <button
                type="button"
                className="btn small ghost banner-action"
                onClick={() => onQueryChange("")}
              >
                Clear search
              </button>
            </>
          )}
        </div>
      )}

      <ul
        className={`skill-list${enterAnim ? " skill-list--enter" : ""}`}
        role="listbox"
        aria-label="Skills"
      >
        {skills.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              className={`skill-item ${selectedId === s.id ? "active" : ""}`}
              onClick={() => onSelect(s.id)}
              role="option"
              aria-selected={selectedId === s.id}
            >
              <div className="skill-item-top">
                <span className="skill-name" title={s.name}>
                  {s.name}
                </span>
                <span className="skill-badges">
                  {s.hasScripts && <span className="chip">scripts</span>}
                  {s.hasReferences && <span className="chip">references</span>}
                </span>
              </div>
              <p className="skill-desc" title={s.description || undefined}>
                {s.description || "No description"}
              </p>
              {s.id !== s.name && (
                <span className="skill-id" title={s.id}>
                  {s.id}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
