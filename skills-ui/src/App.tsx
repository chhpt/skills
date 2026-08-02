import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchSkill, fetchSkills } from "./api";
import { Sidebar } from "./components/Sidebar";
import { SkillDetailView } from "./components/SkillDetail";
import type { SkillDetail, SkillSummary } from "./types";

export default function App() {
  const [skills, setSkills] = useState<SkillSummary[]>([]);
  const [root, setRoot] = useState("");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SkillDetail | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [detailNonce, setDetailNonce] = useState(0);

  const loadList = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      const data = await fetchSkills();
      setSkills(data.skills);
      setRoot(data.root);
    } catch (e) {
      setListError(
        e instanceof Error
          ? e.message
          : "Unable to load skills. Check the connection and try Refresh.",
      );
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    void fetchSkill(selectedId)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((e) => {
        if (!cancelled) {
          setDetail(null);
          setDetailError(
            e instanceof Error
              ? e.message
              : "Unable to open this skill. Try again or pick another.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, detailNonce]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return skills;
    return skills.filter(
      (s) =>
        s.id.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q),
    );
  }, [skills, query]);

  const onSelect = (id: string) => {
    setSelectedId(id);
    setMobileShowDetail(true);
  };

  return (
    <div className={`app ${mobileShowDetail ? "show-detail" : ""}`}>
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            Sk
          </span>
          <div>
            <h1>Skills Manager</h1>
            <p className="subtitle" title={root}>
              {root ? shortenPath(root) : "Local skill catalog"}
            </p>
          </div>
        </div>
        <div className="header-meta">
          <span className="count-pill" title="Matching / total skills">
            {listLoading ? "…" : `${filtered.length} / ${skills.length}`}
          </span>
          <button type="button" className="btn ghost" onClick={() => void loadList()}>
            Refresh
          </button>
        </div>
      </header>

      <div className="app-body">
        <Sidebar
          skills={filtered}
          selectedId={selectedId}
          query={query}
          onQueryChange={setQuery}
          onSelect={onSelect}
          loading={listLoading}
          error={listError}
          total={skills.length}
        />

        <main className="detail-pane">
          <button
            type="button"
            className="mobile-back"
            onClick={() => setMobileShowDetail(false)}
          >
            ← Catalog
          </button>

          {!selectedId && !listLoading && (
            <div className="empty-state">
              <div className="empty-state-mark" aria-hidden>
                ✦
              </div>
              <h2>Select a skill</h2>
              <p>
                Pick one from the catalog to read SKILL.md, metadata, and project
                files.
              </p>
            </div>
          )}

          {selectedId && detailLoading && (
            <div className="empty-state">
              <div className="empty-state-mark" aria-hidden>
                …
              </div>
              <p className="muted">Opening skill…</p>
            </div>
          )}

          {selectedId && detailError && !detailLoading && (
            <div className="empty-state error">
              <div className="empty-state-mark" aria-hidden>
                !
              </div>
              <h2>Unable to open skill</h2>
              <p>{detailError}</p>
              <p className="empty-hint">Try again, or pick another skill from the catalog.</p>
              <button
                type="button"
                className="btn small empty-action"
                onClick={() => setDetailNonce((n) => n + 1)}
              >
                Try again
              </button>
            </div>
          )}

          {detail && !detailLoading && <SkillDetailView skill={detail} />}
        </main>
      </div>
    </div>
  );
}

function shortenPath(p: string): string {
  const m = p.match(/^\/Users\/[^/]+(\/.*)?$/);
  if (m) return `~${m[1] ?? ""}`;
  return p;
}
