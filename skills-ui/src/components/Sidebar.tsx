import { useMemo, useState } from "react";
import type { SkillCategory, SkillSummary } from "../types";

type Props = {
  skills: SkillSummary[];
  categories: SkillCategory[];
  selectedId: string | null;
  query: string;
  onQueryChange: (q: string) => void;
  onSelect: (id: string) => void;
  loading: boolean;
  error: string | null;
  total: number;
};

const UNCATEGORIZED_ID = "__uncategorized__";

type Group = {
  id: string;
  label: string;
  skills: SkillSummary[];
};

export function Sidebar({
  skills,
  categories,
  selectedId,
  query,
  onQueryChange,
  onSelect,
  loading,
  error,
  total,
}: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const groups = useMemo<Group[]>(() => {
    const byCategory = new Map<string, SkillSummary[]>();
    const uncategorized: SkillSummary[] = [];
    for (const s of skills) {
      if (s.category && categories.some((c) => c.id === s.category)) {
        const list = byCategory.get(s.category) ?? [];
        list.push(s);
        byCategory.set(s.category, list);
      } else {
        uncategorized.push(s);
      }
    }
    const result: Group[] = categories
      .map((c) => ({
        id: c.id,
        label: c.label,
        skills: byCategory.get(c.id) ?? [],
      }))
      .filter((g) => g.skills.length > 0);
    if (uncategorized.length > 0) {
      result.push({
        id: UNCATEGORIZED_ID,
        label: "未分组",
        skills: uncategorized,
      });
    }
    return result;
  }, [skills, categories]);

  const toggleGroup = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // While searching, ignore collapsed state so all matches stay visible.
  const searching = query.trim().length > 0;

  return (
    <aside className="sidebar">
      <div className="sidebar-label">Catalog</div>
      <div className="search-box">
        <input
          type="search"
          placeholder="Search by name or description…"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          autoFocus
          aria-label="Search skills"
        />
      </div>

      {error && <div className="banner error">{error}</div>}

      {loading && <div className="banner muted">Scanning skills…</div>}

      {!loading && !error && skills.length === 0 && (
        <div className="banner muted">
          {total === 0 ? "No skills found." : "No matches."}
        </div>
      )}

      <ul className="skill-list" role="listbox" aria-label="Skills">
        {groups.map((g) => {
          const isCollapsed = !searching && collapsed.has(g.id);
          return (
            <li key={g.id} className="skill-group">
              <button
                type="button"
                className="skill-group-header"
                onClick={() => toggleGroup(g.id)}
                aria-expanded={!isCollapsed}
              >
                <span
                  className={`skill-group-chevron ${isCollapsed ? "collapsed" : ""}`}
                  aria-hidden
                >
                  ▾
                </span>
                <span className="skill-group-label">{g.label}</span>
                <span className="skill-group-count">{g.skills.length}</span>
              </button>
              {!isCollapsed && (
                <ul className="skill-group-items" role="group" aria-label={g.label}>
                  {g.skills.map((s) => (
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
                            {s.hasReferences && <span className="chip">refs</span>}
                          </span>
                        </div>
                        <p
                          className="skill-desc"
                          title={s.description || undefined}
                        >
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
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
