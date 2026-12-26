import { useMemo, useState } from "react";
import gapRegister from "../../data/gap-resolutions.json";
import { aircraft, engines, sources } from "../data";
import { uiText } from "../uiText";
import { BenchmarkTable, ClimbBenchmarkTable } from "./PerformanceView";

import catalog from "../../data/catalog.json";
import type { ResearchRow } from "../core/types";
const { coverage } = catalog;
const research = (catalog.records as ResearchRow[]).map((r) => ({
  ...r,
  point: uiText(r.point),
  value: uiText(r.value),
  status: uiText(r.status),
  note: uiText(r.note),
}));
const gaps = gapRegister.items.map((g) => ({
  ...g,
  treatment: uiText(g.treatment),
  action: uiText(g.action),
  remaining: uiText(g.remaining),
}));
export default function DataLibrary() {
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("All statuses"),
    [page, setPage] = useState(0),
    [view, setView] = useState<"records" | "gaps" | "validation">("records");
  const rows = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return research.filter(
      (r) =>
        (status === "All statuses" || r.status === status) &&
        terms.every((t) =>
          `${r.subject} ${r.point} ${r.value} ${r.note} ${r.sources.join(" ")}`
            .toLowerCase()
            .includes(t),
        ),
    );
  }, [query, status]);
  const perPage = 35,
    pages = Math.max(1, Math.ceil(rows.length / perPage)),
    currentPage = Math.min(page, pages - 1);
  return (
    <>
      <div className="section-heading">
        <div>
          <div className="eyebrow">Sources & Methods</div>
          <h2>Datasets</h2>
        </div>
        <span className="badge neutral">
          {research.length} observations · {Object.keys(sources).length} sources
        </span>
      </div>
      <div className="library-stats">
        <div>
          <strong>{coverage.length}</strong>
          <span>catalog groups researched</span>
        </div>
        <div>
          <strong>{aircraft.length}</strong>
          <span>scoped calculation profiles</span>
        </div>
        <div>
          <strong>{engines.length}</strong>
          <span>engine reference choices</span>
        </div>
        <div>
          <strong>{gapRegister.items.length}</strong>
          <span>tracked gap treatments</span>
        </div>
      </div>
      <div className="library-navigation segmented">
        <button
          className={view === "records" ? "active" : ""}
          onClick={() => setView("records")}
        >
          Research records
        </button>
        <button
          className={view === "gaps" ? "active" : ""}
          onClick={() => setView("gaps")}
        >
          Gap treatments
        </button>
        <button
          className={view === "validation" ? "active" : ""}
          onClick={() => setView("validation")}
        >
          Reference checks
        </button>
      </div>
      {view === "validation" ? (
        <>
          <BenchmarkTable allAircraft={aircraft} allEngines={engines} />
          <ClimbBenchmarkTable allAircraft={aircraft} allEngines={engines} />
        </>
      ) : view === "gaps" ? (
        <>
          <div className="notice">
            Each entry describes the current calculation and the aircraft
            records, operating maps or test results still needed to verify it.
          </div>
          <div className="gap-list">
            {gaps.map((g) => (
              <details className="card" key={g.recordId}>
                <summary>
                  <span>
                    <small>{uiText(g.subject)}</small>
                    <strong>{uiText(g.point)}</strong>
                  </span>
                  <span className="badge neutral">{g.treatment}</span>
                </summary>
                <p>{g.action}</p>
                <p className="muted">
                  <strong>Still needed:</strong> {g.remaining}
                </p>
              </details>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="card table-card">
            <div className="library-filters">
              <label className="search-field">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <circle cx="10" cy="10" r="6" />
                  <path d="m15 15 5 5" />
                </svg>
                <input
                  type="search"
                  aria-label="Search research catalog"
                  placeholder="Search aircraft, data points, engines or sources…"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(0);
                  }}
                />
              </label>
              <select
                aria-label="Filter research status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(0);
                }}
              >
                {[
                  "All statuses",
                  ...new Set(research.map((r) => r.status)),
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="table-scroll">
              <table className="research-table">
                <thead>
                  <tr>
                    <th>Aircraft / component</th>
                    <th>Data point & value</th>
                    <th>Provenance</th>
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .slice(currentPage * perPage, (currentPage + 1) * perPage)
                    .map((r) => (
                      <tr key={r.id}>
                        <td>
                          <strong>{r.subject}</strong>
                          <small>{r.id}</small>
                          <span
                            className={
                              "badge status-" +
                              r.status.toLowerCase().replaceAll(" ", "-")
                            }
                          >
                            {r.status}
                          </span>
                        </td>
                        <td>
                          <strong>{r.point}</strong>
                          <span className="data-value">{r.value}</span>
                          <small>{r.note}</small>
                        </td>
                        <td>
                          {r.sources.map(
                            (s) =>
                              sources[s] && (
                                <a
                                  key={s}
                                  href={sources[s].url}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {s} ↗
                                </a>
                              ),
                          )}
                          <small>
                            {r.locator ||
                              (!r.sources.length
                                ? "Source / measurement not acquired"
                                : "")}
                          </small>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {rows.length === 0 && (
              <div className="empty-state">
                <p>
                  No matching records. Try a model name or data-point keyword.
                </p>
                <button
                  className="button secondary"
                  onClick={() => {
                    setQuery("");
                    setStatus("All statuses");
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
            <div className="pagination">
              <span>
                {rows.length.toLocaleString()} matching records · page{" "}
                {currentPage + 1} of {pages}
              </span>
              <div>
                <button
                  className="button secondary small"
                  disabled={currentPage === 0}
                  onClick={() => setPage(currentPage - 1)}
                >
                  ← Previous
                </button>
                <button
                  className="button secondary small"
                  disabled={currentPage >= pages - 1}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next →
                </button>
              </div>
            </div>
          </div>
          <details className="card method-details">
            <summary>
              Full Catalog Coverage <span>+</span>
            </summary>
            <div className="coverage-grid">
              {coverage.map((c) => (
                <div key={c.group}>
                  <h4>{c.group}</h4>
                  <p>{uiText(c.models)}</p>
                  <small>{uiText(c.note)}</small>
                </div>
              ))}
            </div>
          </details>
          <p className="muted">
            “Multiple” identifies a located table, curve or collection of
            options; it does not mean a complete operational map is digitized.
            Pending entries have no value. Source conflicts remain visible and
            are excluded from automatic model defaults.
          </p>
        </>
      )}
    </>
  );
}
