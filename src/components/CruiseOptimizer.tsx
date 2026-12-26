import { useEffect, useMemo, useState } from "react";
import { displayUnits } from "../core/displayUnits";
import {
  grid,
  goals,
  optimum,
  refineBand,
  score,
  type Goal,
  type Progress,
  type Search,
  type Cell,
  type Variables,
} from "../core/optimization";
import { hasMixtureControl } from "../core/performance";
import { propellers, powerRequest } from "../core/propeller";
import type { Scenario, Units } from "../core/types";
import { U } from "../core/units";
import { Metric, NumberField } from "./Fields";
import { fmt, time } from "./PerformanceView";

function scale(
  goal: Goal,
  u: ReturnType<typeof displayUnits>,
): [number, string, number] {
  switch (goal) {
    case "tripTime":
    case "endurance":
      return [60, "min", 0];
    case "flow":
      return [u.flow, u.flowName, 1];
    case "nmPerFuel":
    case "tripNmPerFuel":
      return [1 / u.volume, "nm/" + u.volumeName, 2];
    case "efficiency":
      return [0.01, "%", 1];
    case "speed":
    case "ground":
      return [u.speed, u.speedName, 0];
    case "climb":
      return [u.climb, u.climbName, 1];
    case "tripRange":
    case "range":
      return [u.distance, u.distanceName, 0];
    default:
      return [u.volume, u.volumeName, 1];
  }
}
interface Output {
  job: Search;
  rows: Cell[][];
  error?: string;
}
function useSweep(job: Search | null) {
  const [output, update] = useState<Output | null>(null);
  useEffect(() => {
    if (!job) return;
    const worker = new Worker(
      new URL("../core/optimizer.worker.ts", import.meta.url),
      { type: "module" },
    );
    const rows: Cell[][] = [];
    worker.onmessage = ({ data }: MessageEvent<Progress>) => {
      if ("error" in data) update({ job, rows: [], error: data.error });
      else {
        rows.push(data.row);
        update({ job, rows: rows.slice() });
      }
      if ("error" in data || rows.length === job.levels.length)
        worker.terminate();
    };
    worker.onerror = () =>
      update({
        job,
        rows: [],
        error: "Could not calculate the grid. Close and reopen to try again.",
      });
    const timer = setTimeout(() => worker.postMessage(job), 180);
    return () => {
      clearTimeout(timer);
      worker.terminate();
    };
  }, [job]);
  return output?.job === job ? output : null;
}
type Props = Pick<Search, "a" | "engine" | "stock" | "s"> & {
  units: Units;
  current: number;
  set: (patch: Partial<Scenario>) => void;
};
export function CruiseOptimizer({
  a,
  stock,
  engine,
  s,
  current,
  units,
  set,
}: Props) {
  const u = displayUnits(units);
  const [open, expand] = useState(true);
  const [goal, choose] = useState<Goal>("nmPerFuel");
  const [vary, toggle] = useState<Variables>({
    altitude: true,
    power: true,
    mixture: false,
    propeller: false,
  });
  const [bounds, limit] = useState<{
    low?: number;
    high?: number;
    step?: number;
  }>({});
  const [extraPerMin, allow] = useState(0.1 * U.gal);
  const [deadlineMin, deadline] = useState(180);
  const [selected, inspect] = useState<Cell | null>(null);
  const allowMixture = hasMixtureControl(engine);
  const low = bounds.low ?? Math.max(0, s.atmosphere.fieldElevationM);
  const high = bounds.high ?? 25000 * U.ft;
  const increment = units === "metric" ? 500 : 1000 * U.ft;
  const step =
    bounds.step ??
    Math.max(
      increment,
      increment * Math.ceil((high - low) / increment / 12 - 1e-8),
    );
  const axes = useMemo(
    () => grid(s, current, vary, low, high, step),
    [s, current, vary, low, high, step],
  );
  const issue =
    s.manualPowerW !== null || s.manualFuelM3s !== null
      ? "Clear manual shaft power and fuel flow to optimize."
      : !axes
        ? "Check altitude bounds and requested power. Start at or above departure and use 20–100% power."
        : goal === "tripTrade" && !(extraPerMin >= 0)
          ? "Enter the fuel allowance per minute saved."
          : goal === "tripDeadline" && !(deadlineMin > 0)
            ? "Enter a positive trip time limit."
            : null;
  const job = useMemo(
    () =>
      open && !issue && axes
        ? { a, engine, stock, s, goal, vary, deadlineMin, extraPerMin, ...axes }
        : null,
    [
      open,
      issue,
      axes,
      a,
      engine,
      stock,
      s,
      goal,
      vary,
      deadlineMin,
      extraPerMin,
    ],
  );
  const output = useSweep(job);
  const rows = output?.rows ?? [],
    cells = rows.flat();
  const done = job && rows.length === job.levels.length;
  const top = done ? optimum(cells, goal) : null;
  const focus =
    (selected &&
      cells.find(
        (c) =>
          Math.abs(c.altitude - selected.altitude) < 1e-6 &&
          Math.abs(c.power - selected.power) < 1e-7,
      )) ??
    top ??
    cells.find((c) => c.best) ??
    cells[0];
  const result = focus?.best;
  const finer =
    vary.altitude && done && focus
      ? refineBand(low, high, focus.altitude, step, units === "metric")
      : null;
  const scores = cells.flatMap((c) =>
    c.best && !c.issue ? [score(goal, c.best.value)] : [],
  );
  const min = Math.min(...scores),
    max = Math.max(...scores);
  const [divisor, unit, digits] = scale(goal, u);
  const label = (c: Cell) =>
    fmt(c.altitude / u.altitude) +
    " " +
    u.altitudeName +
    " · " +
    fmt(c.power * 100, 1) +
    "% requested";
  const variables = {
    altitude: "Altitude",
    power: "Power",
    propeller: "Propeller",
    mixture: "Mixture",
  };
  return (
    <details
      className="card optimizer"
      open={open}
      onToggle={(ev) => expand(ev.currentTarget.open)}
    >
      <summary>Cruise Optimization</summary>
      {open && (
        <>
          <div className="sweep-options">
            <div className="field">
              <label htmlFor="sweep-goal">Optimization goal</label>
              <select
                id="sweep-goal"
                value={goal}
                onChange={(ev) => {
                  inspect(null);
                  choose(ev.target.value as Goal);
                }}
              >
                {Object.entries(goals).map(([key, title]) => (
                  <option key={key} value={key}>
                    {title.replace("unit of fuel", u.volumeName)}
                  </option>
                ))}
              </select>
            </div>
            {vary.altitude && (
              <>
                <NumberField
                  label="From MSL"
                  value={low / u.altitude}
                  unit={u.altitudeName}
                  onChange={(n) =>
                    limit({ high: bounds.high, low: n * u.altitude })
                  }
                />
                <NumberField
                  label="To MSL"
                  value={high / u.altitude}
                  unit={u.altitudeName}
                  onChange={(n) =>
                    limit({ low: bounds.low, high: n * u.altitude })
                  }
                />
              </>
            )}
            {goal === "tripTrade" && (
              <NumberField
                label="Extra fuel per minute saved"
                value={extraPerMin / u.volume}
                onChange={(n) => allow(n * u.volume)}
                unit={u.volumeName}
              />
            )}
            {goal === "tripDeadline" && (
              <NumberField
                label="Time limit"
                value={deadlineMin}
                onChange={deadline}
                unit="min"
              />
            )}
          </div>
          <div className="sweep-controls">
            {vary.altitude &&
              (bounds.low !== undefined || bounds.high !== undefined) && (
                <button className="button small" onClick={() => limit({})}>
                  Reset Altitude Range
                </button>
              )}
            <button
              className="text-button"
              onClick={() => {
                const levels =
                  document.querySelector<HTMLDetailsElement>("#weather-aloft");
                const setup =
                  levels?.closest<HTMLDetailsElement>(".scenario-shell");
                if (setup) setup.open = true;
                if (!levels) return;
                levels.open = true;
                requestAnimationFrame(() => {
                  levels
                    .querySelector("summary")
                    ?.focus({ preventScroll: true });
                  levels.scrollIntoView({ block: "center" });
                });
              }}
            >
              Weather Aloft
              {(s.atmosphere.layers?.length ?? 0) > 0
                ? " (" + s.atmosphere.layers!.length + ")"
                : ""}
            </button>
            <span>Vary</span>
            {(Object.keys(variables) as (keyof Variables)[]).map((k) =>
              k === "mixture" && !allowMixture ? null : (
                <label key={k}>
                  <input
                    type="checkbox"
                    aria-label={"Vary " + variables[k]}
                    checked={vary[k]}
                    onChange={() => toggle({ ...vary, [k]: !vary[k] })}
                  />
                  {variables[k]}
                </label>
              ),
            )}
          </div>
          <small>
            {goal === "tripTrade" &&
              "The grid scores trip fuel plus minutes flown times the allowance. Actual fuel burn is shown separately. "}
            {goal === "tripRange" &&
              "The grid shows distance with the selected reserve. Applying settings leaves the route distance unchanged. "}
            Unchecked variables hold their current values.{" "}
            {s.objective === "optimized"
              ? "Best-thrust controls apply."
              : "Select a cell to set altitude and power."}{" "}
            {vary.propeller &&
              "Other propellers use their catalog settings. Installation weight stays fixed."}
          </small>
          {issue || output?.error ? (
            <div className="notice">{issue ?? output?.error}</div>
          ) : (
            job && (
              <>
                <div className="sweep-caption">
                  <strong>MSL ({u.altitudeName}) × Requested Power</strong>
                  <span>
                    {done
                      ? unit
                      : "Computing " +
                        rows.length +
                        " / " +
                        job.levels.length +
                        " rows"}
                  </span>
                </div>
                <div className="sweep-scroll">
                  <table aria-label="Cruise optimization heatmap">
                    <thead>
                      <tr>
                        <th>{u.altitudeName}</th>
                        {job.powers.map((power) => (
                          <th key={power}>
                            {fmt(
                              power * 100,
                              Math.abs(power * 100 - Math.round(power * 100)) >
                                0.01
                                ? 1
                                : 0,
                            )}
                            %
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {job.levels.map((alt, i) => (
                        <tr key={alt}>
                          <th scope="row">{fmt(alt / u.altitude)}</th>
                          {job.powers.map((power, j) => {
                            const c = rows[i]?.[j];
                            if (!c) return <td key={power}>·</td>;
                            const ratio =
                              c.best && !c.issue
                                ? max === min
                                  ? 1
                                  : (score(goal, c.best.value) - min) /
                                    (max - min)
                                : null;
                            const value = c.best
                              ? fmt(c.best.value / divisor, digits)
                              : "—";
                            const title = [
                              label(c),
                              value + " " + unit,
                              c.issue,
                              c === top ? "Best" : "",
                            ]
                              .filter(Boolean)
                              .join(" · ");
                            return (
                              <td key={power}>
                                <button
                                  className={[
                                    c === top ? "winner" : "",
                                    Math.abs(current - power) < 1e-7 &&
                                    Math.abs(s.altitudeM - alt) < 1e-6
                                      ? "active-setting"
                                      : "",
                                    c.issue ? "limited" : "",
                                  ].join(" ")}
                                  style={
                                    ratio === null
                                      ? undefined
                                      : {
                                          backgroundColor:
                                            "color-mix(in srgb, var(--climb-line) " +
                                            (7 + ratio * 47) +
                                            "%, var(--panel))",
                                        }
                                  }
                                  title={title}
                                  aria-label={title}
                                  aria-pressed={focus === c}
                                  onClick={() => {
                                    inspect(c);
                                    set({
                                      altitudeM: c.altitude,
                                      ...powerRequest(s, c.power),
                                    });
                                  }}
                                >
                                  {value}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="sweep-key">
                  <span>
                    {axes?.powers.some((p) => Math.abs(p - current) < 1e-7) &&
                    axes.levels.some((h) => Math.abs(h - s.altitudeM) < 1e-6)
                      ? "● Current axes"
                      : "Current · " +
                        fmt(s.altitudeM / u.altitude) +
                        " " +
                        u.altitudeName +
                        " · " +
                        fmt(100 * current, 1) +
                        "%"}
                  </span>
                  <span>★ Best</span>
                  <span>Hatched · unavailable or limited</span>
                  <span>Stronger color · better</span>
                </div>
                {done && !top && (
                  <div className="notice">
                    No eligible setting.{" "}
                    {[...new Set(cells.map((c) => c.issue))]
                      .filter(Boolean)
                      .slice(0, 4)
                      .join(" · ")}
                  </div>
                )}
                {focus && (
                  <div className="sweep-preview">
                    <strong>
                      {label(focus)}
                      {result
                        ? " · " + fmt(result.delivered * 100, 1) + "% delivered"
                        : ""}
                    </strong>
                    {focus.issue && <div className="notice">{focus.issue}</div>}
                    {result?.extraDrag && (
                      <p className="muted">
                        Parts of this descent require extra drag at idle.
                      </p>
                    )}
                    {result && (
                      <>
                        <div className="muted">
                          {
                            propellers.find((p) => p.id === result.propellerId)
                              ?.name
                          }
                          {allowMixture
                            ? " · " +
                              {
                                economy: "Economy",
                                rich: "Full rich",
                                power: "Best power",
                              }[result.mixture]
                            : ""}
                        </div>
                        <div className="inline-metrics">
                          <Metric
                            label="TAS"
                            value={fmt(result.speed / u.speed, 1)}
                            unit={u.speedName}
                          />
                          <Metric
                            label="Along-Track Wind"
                            value={fmt(result.wind / u.speed, 1)}
                            unit={u.speedName}
                          />
                          <Metric
                            label="Groundspeed"
                            value={fmt(
                              (result.speed + result.wind) / u.speed,
                              1,
                            )}
                            unit={u.speedName}
                          />
                          <Metric
                            label="Fuel Flow"
                            value={fmt(result.flow / u.flow, 1)}
                            unit={u.flowName}
                          />
                          <Metric
                            label="Cruise Efficiency"
                            value={fmt(result.nmPerFuel * u.volume, 2)}
                            unit={"nm/" + u.volumeName}
                          />
                          {result.seconds !== undefined && (
                            <Metric
                              label="Trip Time"
                              value={time(result.seconds)}
                            />
                          )}
                          {result.burn !== undefined && (
                            <Metric
                              label="Trip Fuel"
                              value={fmt(result.burn / u.volume, 1)}
                              unit={u.volumeName}
                            />
                          )}
                        </div>
                      </>
                    )}
                    <div className="sweep-controls">
                      {finer && (
                        <button className="button" onClick={() => limit(finer)}>
                          Refine Altitude
                        </button>
                      )}
                      {top && top !== focus && (
                        <button className="button" onClick={() => inspect(top)}>
                          Inspect Best
                        </button>
                      )}
                      {result && !focus.issue && done && (
                        <button
                          className="button primary"
                          onClick={() => set(result.patch)}
                        >
                          {focus === top
                            ? "Use Optimal Settings"
                            : "Use Selected Settings"}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )
          )}
        </>
      )}
    </details>
  );
}
