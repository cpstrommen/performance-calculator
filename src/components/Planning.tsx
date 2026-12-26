import { useEffect, useMemo, useState } from "react";
import { runwayDefaults, type Setup } from "../core/runway";
import type { Scenario, Units } from "../core/types";
import type {
  Overlay,
  PayloadJob,
  PayloadPoint,
  PayloadRow,
} from "../core/payload";
import { U } from "../core/units";
import { displayUnits, fmt, time } from "./PerformanceView";
import { NumberField, Metric } from "./Fields";
import { RunwayPanel } from "./Runways";
import { Chart } from "./Chart";
type Tab = "mission" | "loading";
interface Props extends Setup {
  units: Units;
  set: (patch: Partial<Scenario>) => void;
  arrival?: number;
  tab: string;
  navigate: (id: Tab) => void;
}
export function Planning({
  a,
  s,
  engine,
  stock,
  units,
  tab,
  navigate,
  set,
  arrival,
}: Props) {
  const [overlay, compare] = useState<Overlay | null>(null);
  const [strips, update] = useState(runwayDefaults);
  const [constrain, tie] = useState(false);
  const [limits, change] = useState<Record<string, number>>(() =>
    Object.fromEntries(
      a.stations
        .filter((st) => /baggage/i.test(st.name))
        .map((st) => [st.id, st.maxKg ?? 100 * U.lb]),
    ),
  );
  const setup = useMemo(() => ({ a, s, engine, stock }), [a, s, engine, stock]);
  const runwayLimits = constrain ? strips : null;
  const job = useMemo(
    () => ({ ...setup, limits, strips: runwayLimits, overlay }),
    [setup, limits, runwayLimits, overlay],
  );
  const [request, calculate] = useState<PayloadJob | null>(null);
  const [result, save] = useState<{
    job: PayloadJob;
    rows: PayloadRow[];
    total: number;
    done?: boolean;
    error?: string;
  } | null>(null);
  const [selection, select] = useState<PayloadPoint | null>(null);
  const current =
    request === job ? (result?.job === job ? result : null) : null;
  const rows = current?.rows ?? [];
  const active = request === job;
  useEffect(() => {
    if (!active) return;
    const worker = new Worker(
      new URL("../core/payload.worker.ts", import.meta.url),
      { type: "module" },
    );
    const data: PayloadRow[] = [];
    worker.onmessage = ({
      data: msg,
    }: {
      data: { row?: PayloadRow; done?: boolean; error?: string; total: number };
    }) => {
      if (msg.row) data.push(msg.row);
      save({
        job,
        rows: msg.error ? [] : data.slice(),
        total: msg.total,
        done: msg.done,
        error: msg.error,
      });
      if (msg.done) worker.terminate();
    };
    worker.onerror = () =>
      save({
        job,
        rows: [],
        total: 0,
        error: "Could not calculate the payload curve.",
      });
    worker.postMessage(job);
    return () => worker.terminate();
  }, [active, job]);
  if (tab !== "mission" && tab !== "loading") return null;
  function jump(to: Tab, id: string) {
    navigate(to);
    requestAnimationFrame(() => {
      const card = document.getElementById(id);
      if (card) {
        card.tabIndex = -1;
        card.focus({ preventScroll: true });
        card.scrollIntoView({ block: "start" });
      }
    });
  }
  const u = displayUnits(units);
  const full = tab === "loading";
  const ranked = [...rows].sort((a, b) => b.payload - a.payload);
  const maxPoints = ranked.flatMap((c) => (c.max ? [c.max] : []));
  const compared = ranked.flatMap((row) =>
    row.comparison === undefined
      ? []
      : [{ x: row.comparison / u.distance, y: row.payload / u.mass }],
  );
  const comparisons = {
    altitude: {
      name: "Cruise altitude",
      unit: u.altitudeName,
      scale: u.altitude,
      start: Math.min(30000 * U.ft, s.altitudeM + 2000 * U.ft),
    },
    power: { name: "Requested power", unit: "%", scale: 0.01, start: 0.65 },
    wind: {
      name: "Wind shift at every level",
      unit: u.speedName,
      scale: u.speed,
      start: -10 * U.knot,
    },
    reserve: {
      name: "Fuel reserve",
      unit: "min",
      scale: 60,
      start: s.reserveSeconds === 3600 ? 2700 : 3600,
    },
  };
  const variation = overlay && comparisons[overlay.key];
  const mine = rows.find((r) => r.current);
  const point =
    selection &&
    rows.some((r) => r.max === selection || r.minimum === selection)
      ? selection
      : (mine?.minimum ?? mine?.max ?? maxPoints[0]);
  const running = active && !current?.error && !current?.done;
  const payload = Object.values(s.stationMasses).reduce((x, y) => x + y, 0);
  const mass = (v: number) => fmt(v / u.mass, 1) + " " + u.massName;
  const range = (v: number) => fmt(v / u.distance, 1) + " " + u.distanceName;
  const rowForTrip = ranked.find(
    (c) =>
      c.minimum &&
      Object.entries(limits).every(
        ([id, cap]) => c.minimum!.stationMasses[id] <= cap + 1e-6,
      ),
  );
  const volume = (v: number) => fmt(v / u.volume, 1) + " " + u.volumeName;
  const linked = (
    <section id="payload" className="card linked-plan">
      <div className="card-heading">
        <h3>Payload–Range</h3>
        {!full ? (
          <button
            className="button small"
            onClick={() => jump("loading", "payload")}
          >
            Adjust Payload & Range
          </button>
        ) : (
          <button
            className="button small"
            onClick={() => jump("mission", "runways")}
          >
            View Trip & Runways
          </button>
        )}
      </div>
      <div className="inline-metrics">
        <Metric label="Current Payload" value={mass(payload)} />
        <Metric label="Route Distance" value={range(s.missionDistanceM)} />
        <Metric label="Planning Fuel" value={volume(s.fuelM3)} />
      </div>
      {full && (
        <>
          <p className="muted">
            Crew stays fixed. Checked stations fill in the order shown. Edit the
            search cap for stations without a published limit.
          </p>
          <div className="plan-fields">
            {a.stations
              .filter((st) => st.id !== "pilot")
              .map((st) => {
                const enabled = st.id in limits;
                return (
                  <div key={st.id}>
                    <label className="checkbox-field">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() => {
                          const next = { ...limits };
                          if (enabled) delete next[st.id];
                          else
                            next[st.id] =
                              st.maxKg ??
                              Math.max(s.stationMasses[st.id], 180 * U.lb);
                          change(next);
                        }}
                      />
                      Vary {st.name}
                    </label>
                    {enabled ? (
                      <NumberField
                        label={st.name + " cap"}
                        value={limits[st.id] / u.mass}
                        unit={u.massName}
                        onChange={(n) =>
                          change({ ...limits, [st.id]: n * u.mass })
                        }
                      />
                    ) : (
                      <p className="muted">
                        Fixed · {mass(s.stationMasses[st.id])}
                      </p>
                    )}
                  </div>
                );
              })}
          </div>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={constrain}
              onChange={() => tie(!constrain)}
            />
            Include runway and margin constraints
          </label>
          <div className="plan-fields">
            <div className="field">
              <label htmlFor="range-overlay">Range Sensitivity</label>
              <select
                id="range-overlay"
                value={overlay?.key ?? ""}
                onChange={(ev) => {
                  const key = ev.target.value as Overlay["key"];
                  compare(key ? { key, value: comparisons[key].start } : null);
                }}
              >
                <option value="">No overlay</option>
                {Object.entries(comparisons).map(([key, v]) => (
                  <option key={key} value={key}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            {overlay && variation && (
              <NumberField
                label={"Compare · " + variation.name}
                value={overlay.value / variation.scale}
                unit={variation.unit}
                onChange={(n) =>
                  compare({ ...overlay, value: n * variation.scale })
                }
              />
            )}
          </div>
          {variation && (
            <small>
              Dashed curve for comparison only. Applying a point uses the active
              scenario.
            </small>
          )}
          <div className="sweep-controls">
            <button
              className="button primary"
              disabled={active && !running && !current?.error}
              onClick={() => {
                if (active) {
                  calculate(null);
                  save(null);
                } else calculate(job);
              }}
            >
              {current?.error
                ? "Clear Search"
                : running
                  ? "Stop Search"
                  : active
                    ? "Search Complete"
                    : "Calculate Payload–Range"}
            </button>
            {running && (
              <span role="status">
                {current && rows.length >= current.total
                  ? "Refining payload limit…"
                  : "Calculating " +
                    rows.length +
                    (current ? " of " + current.total : "") +
                    " load cases"}
              </span>
            )}
          </div>
          {current?.error && <div className="notice">{current.error}</div>}
          {(maxPoints.length > 0 || compared.length > 0) && (
            <Chart
              xLabel={"Trip range (" + u.distanceName + ")"}
              yLabel={"Payload (" + u.massName + ")"}
              series={[
                {
                  name: "Maximum range",
                  color: "var(--climb-line)",
                  points: maxPoints.map((p) => ({
                    x: p.distance / u.distance,
                    y: p.payload / u.mass,
                  })),
                },
                ...(compared.length && variation
                  ? [
                      {
                        name: variation.name,
                        color: "var(--accent)",
                        dashed: true,
                        points: compared,
                      },
                    ]
                  : []),
              ]}
              xDomain={[
                0,
                (1.06 *
                  Math.max(
                    s.missionDistanceM,
                    ...compared.map((d) => d.x * u.distance),
                    ...maxPoints.map((p) => p.distance),
                  )) /
                  u.distance,
              ]}
              yDomain={[
                Math.max(
                  0,
                  (Math.min(payload, ...ranked.map((p) => p.payload)) -
                    0.15 *
                      Math.max(1, payload, ...ranked.map((p) => p.payload))) /
                    u.mass,
                ),
                (1.12 * Math.max(1, payload, ...ranked.map((p) => p.payload))) /
                  u.mass,
              ]}
              dots={[
                {
                  x: s.missionDistanceM / u.distance,
                  y: payload / u.mass,
                  label: "Current trip",
                  color: "var(--arrival-line)",
                },
                ...compared.map((p, i) => ({
                  ...p,
                  label: "Comparison " + (i + 1),
                  color: "var(--accent)",
                })),
                ...maxPoints.map((p, i) => ({
                  x: p.distance / u.distance,
                  y: p.payload / u.mass,
                  label:
                    "Load " +
                    (i + 1) +
                    " · " +
                    (Math.abs(p.fuel - a.fuelCapacityM3) < 1e-8
                      ? "Full tanks"
                      : p.limit),
                  color: point === p ? "var(--text)" : "var(--climb-line)",
                })),
              ]}
              onPickX={
                !maxPoints.length
                  ? undefined
                  : (x) =>
                      select(
                        maxPoints.reduce((p, q) =>
                          Math.abs(q.distance / u.distance - x) <
                          Math.abs(p.distance / u.distance - x)
                            ? q
                            : p,
                        ),
                      )
              }
            />
          )}
          {rows.length > 0 && (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Payload</th>
                    <th>Max Range</th>
                    {variation && <th>Comparison Range</th>}
                    <th>Min. Fuel for Route</th>
                    <th>Constraint</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((r, i) => (
                    <tr key={i}>
                      <td>
                        {mass(r.payload)}
                        {r.current ? " · current" : ""}
                      </td>
                      <td>
                        {r.max ? (
                          <button
                            className="button small"
                            onClick={() => select(r.max)}
                          >
                            {range(r.max.distance)}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                      {variation && (
                        <td>
                          {r.comparison === undefined
                            ? "—"
                            : range(r.comparison)}
                        </td>
                      )}
                      <td>
                        {r.minimum ? (
                          <button
                            className="button small"
                            onClick={() => select(r.minimum)}
                          >
                            {volume(r.minimum.fuel)}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{r.issue || r.max?.limit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {point && (
        <>
          <p className="muted">
            Preview ·{" "}
            {a.stations
              .map((st) => st.name + " " + mass(point.stationMasses[st.id]))
              .join(" · ")}
          </p>
          {point.extraDrag && (
            <p className="muted">
              Parts of this descent require extra drag at idle.
            </p>
          )}
          <div className="inline-metrics">
            <Metric label="Selected Payload" value={mass(point.payload)} />
            <Metric label="Distance" value={range(point.distance)} />
            <Metric label="Fuel" value={volume(point.fuel)} />
            <Metric
              label="Reserve Margin"
              value={volume(point.remaining - point.reserve)}
            />
            <Metric label="Flight Time" value={time(point.time)} />
            <Metric
              label="Binding Constraint"
              value={
                point === rows.find((row) => row.minimum === point)?.minimum
                  ? point.remaining - point.reserve < 0.05 * U.gal
                    ? "Reserve"
                    : "Loading or runway"
                  : point.limit
              }
            />
          </div>
          {full && (
            <div className="sweep-controls">
              <button
                className="button primary"
                onClick={() =>
                  set({
                    stationMasses: point.stationMasses,
                    fuelM3: point.fuel,
                    ...(point.distance !== s.missionDistanceM
                      ? { missionDistanceM: point.distance }
                      : {}),
                  })
                }
              >
                {point.distance !== s.missionDistanceM
                  ? "Apply Load, Fuel & Distance"
                  : "Apply Load & Fuel"}
              </button>
              {point.distance !== s.missionDistanceM && (
                <button
                  className="button"
                  onClick={() => set({ missionDistanceM: point.distance })}
                >
                  Use This Distance
                </button>
              )}
            </div>
          )}
        </>
      )}
      {current && !current.error && !running && (
        <p className="muted">
          {rowForTrip
            ? "Highest sampled payload for route · " + mass(rowForTrip.payload)
            : "No sampled load meets this route."}
          {mine?.max &&
            " · Current load range " +
              range(mine.max.distance) +
              " · " +
              Math.max(1, Math.ceil(s.missionDistanceM / mine.max.distance)) +
              " leg(s) assuming identical conditions and refueling"}
        </p>
      )}
    </section>
  );
  const field = (
    <RunwayPanel
      job={setup}
      units={units}
      strips={strips}
      update={update}
      arrival={arrival}
      compact={full}
      jump={() => jump("mission", "runways")}
    />
  );
  return full ? (
    <>
      {linked}
      {field}
    </>
  ) : (
    <>
      {field}
      {linked}
    </>
  );
}
