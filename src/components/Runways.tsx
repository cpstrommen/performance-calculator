import { Chart } from "./Chart";
import { useState, useMemo } from "react";
import {
  assess,
  hasStockTable,
  runwayWeight,
  runway,
  handbook,
  type End,
  type Setup,
  type Strip,
  type Runways,
} from "../core/runway";
import { U } from "../core/units";
import type { Units } from "../core/types";
import { displayUnits, fmt } from "./PerformanceView";
import { NumberField, Metric } from "./Fields";

export function RunwayPanel({
  job,
  units,
  strips,
  update,
  arrival,
  compact,
  jump,
}: {
  job: Setup;
  units: Units;
  strips: Runways;
  update: (s: Runways) => void;
  arrival?: number;
  compact: boolean;
  jump: () => void;
}) {
  const [take, land] = useMemo(
    () =>
      (["departure", "arrival"] as const).map((end) => {
        const evaluation = assess(job, end, strips[end], arrival);
        return {
          ...evaluation,
          bound: evaluation.result ? runwayWeight(job, end, strips[end]) : null,
        };
      }),
    [job, strips, arrival],
  );
  const both = hasStockTable(job);
  const poh =
    hasStockTable(job, "departure") || hasStockTable(job, "arrival")
      ? handbook(job.a.id)
      : null;
  const u = displayUnits(units);
  function card(end: End) {
    const poh = hasStockTable(job, end) ? handbook(job.a.id) : null;
    const dep = end === "departure",
      title = dep ? "Takeoff" : "Landing";
    const strip = strips[end],
      { result: r, error, bound } = dep ? take : land;
    const speedWeight =
      poh && r && poh.weights.find((w) => w >= r.mass / U.lb - 1e-6);
    const edit = (patch: Partial<Strip>) =>
      update({ ...strips, [end]: { ...strip, ...patch } });
    function field(
      k: keyof Omit<Strip, "grass">,
      label: string,
      scale = 1,
      unit = "",
      offset = 0,
    ) {
      const n = strip[k];
      return (
        <NumberField
          label={title + " " + label}
          value={n === null ? NaN : n / scale + offset}
          unit={unit}
          onChange={(v) =>
            edit({
              [k]: Number.isFinite(v)
                ? (v - offset) * scale
                : ["wind", "temperature", "qnh"].includes(k)
                  ? null
                  : NaN,
            })
          }
        />
      );
    }
    const length = (label: string, m: number) => (
      <Metric label={label} value={fmt(m / u.altitude)} unit={u.altitudeName} />
    );
    return (
      <div className="strip" key={end}>
        <h4>
          {title}
          {!both && <small> · {poh ? "POH" : "Physics"}</small>} ·{" "}
          {fmt(
            (dep
              ? job.s.atmosphere.fieldElevationM
              : job.s.destinationElevationM) / u.altitude,
          )}{" "}
          {u.altitudeName} MSL
        </h4>
        {!compact && (
          <>
            <div className="plan-fields">
              {field("length", "runway", u.altitude, u.altitudeName)}
              {field("margin", "margin", 1, "%")}
            </div>
            <details className="input-details">
              <summary>Runway & Weather</summary>
              <p className="muted">
                Blank weather fields follow the scenario. Enter wind speed to
                use true bearings.
              </p>
              <div className="plan-fields">
                {field("heading", "heading", 1, "°")}
                {field("from", "wind from", 1, "°")}
                {field("wind", "wind speed", u.speed, u.speedName)}
                {field(
                  "temperature",
                  "OAT",
                  1 / u.temperatureScale,
                  u.temperatureName,
                  u.temperatureOffset,
                )}
                {field("qnh", "QNH", u.pressure, u.pressureName)}
                {(!poh ||
                  strip.slope !== 0 ||
                  Math.abs(strip.obstacle - 50 * U.ft) > 0.001 ||
                  !Number.isFinite(strip.obstacle)) && (
                  <>
                    {field("slope", "slope", 1, "% uphill")}
                    {field("obstacle", "obstacle", u.altitude, u.altitudeName)}
                  </>
                )}
              </div>
              <label className="checkbox-field">
                <input
                  checked={strip.grass}
                  type="checkbox"
                  onChange={() => edit({ grass: !strip.grass })}
                />
                Dry grass
              </label>
            </details>
            {!poh && (
              <details className="input-details">
                <summary>Engineering Inputs</summary>
                <div className="plan-fields">
                  {field("liftFactor", "CLmax multiplier")}
                  {field("deltaCd", "added CD")}
                  {field(
                    "friction",
                    dep ? "rolling friction" : "braking friction",
                  )}
                  {!dep && field("angle", "approach angle", 1, "°")}
                </div>
              </details>
            )}
          </>
        )}
        {r ? (
          <>
            <div className="inline-metrics">
              <Metric
                label="Weight"
                value={fmt(r.mass / u.mass)}
                unit={u.massName}
              />
              {bound !== null && (
                <>
                  <Metric
                    label="Weight Limit"
                    value={fmt(bound / u.mass)}
                    unit={u.massName}
                  />
                  <Metric
                    label="Weight Margin"
                    value={fmt((bound - r.mass) / u.mass)}
                    unit={u.massName}
                  />
                </>
              )}
            </div>
            {r.mass > job.a.maxMassKg + 1e-5 && (
              <p className="notice">
                Weight exceeds the airframe reference maximum.
              </p>
            )}
            {!compact && (
              <>
                <div className="inline-metrics">
                  {length("Ground Roll", r.roll)}
                  {length("Over Obstacle", r.total)}
                  {r.gradient !== null && (
                    <Metric
                      label={dep ? "Climb Gradient" : "Approach Gradient"}
                      value={fmt(100 * r.gradient, 1)}
                      unit="%"
                    />
                  )}
                </div>
                <div
                  className="strip-track"
                  aria-label={title + " distance breakdown"}
                >
                  {[r.roll, r.total - r.roll, r.planned - r.total].map(
                    (d, i) => (
                      <span
                        key={i}
                        style={{
                          width:
                            (d / Math.max(strip.length, r.planned)) * 100 + "%",
                        }}
                      />
                    ),
                  )}
                  <i
                    style={{
                      left:
                        (100 * strip.length) /
                          Math.max(strip.length, r.planned) +
                        "%",
                    }}
                  />
                </div>
              </>
            )}
            <div className="inline-metrics">
              {length("With Margin", r.planned)}
              {length(
                r.remaining < 0 ? "Shortfall" : "Remaining",
                Math.abs(r.remaining),
              )}
            </div>
            {r.remaining < 0 && (
              <p className="notice">
                Required distance exceeds available runway.
              </p>
            )}
            {!compact && (
              <p className="muted">
                {fmt(r.at.pressureAltitudeM / u.altitude)} {u.altitudeName} PA ·{" "}
                {fmt(
                  r.temperature * u.temperatureScale + u.temperatureOffset,
                  1,
                )}{" "}
                {u.temperatureName} · {fmt(Math.abs(r.head) / u.speed, 1)}{" "}
                {u.speedName} {r.head >= 0 ? "headwind" : "tailwind"}
                {r.cross !== null &&
                  " · " +
                    fmt(Math.abs(r.cross) / u.speed, 1) +
                    " " +
                    u.speedName +
                    " crosswind"}
              </p>
            )}
            {r.reference !== null && (
              <p className="muted">
                <a
                  href={poh!.url + "#page=" + poh!.pages[dep ? 0 : 1]}
                  target="_blank"
                  rel="noreferrer"
                >
                  {fmt(r.reference / u.mass)} {u.massName} POH reference
                </a>{" "}
                · {dep ? "10°" : "30°"} flaps
              </p>
            )}
            {!compact && poh && speedWeight && (
              <p className="muted">
                {dep
                  ? fmt(speedWeight) +
                    " lb row · Liftoff " +
                    poh.takeoffKias[speedWeight][0] +
                    " KIAS · 50 ft " +
                    poh.takeoffKias[speedWeight][1] +
                    " KIAS"
                  : "50 ft · " + poh.landingKias + " KIAS"}
              </p>
            )}
          </>
        ) : (
          <div className="notice">{error}</div>
        )}
      </div>
    );
  }
  return (
    <section id="runways" className="card linked-plan">
      <div className="card-heading">
        <h3>Takeoff & Landing</h3>
        {compact ? (
          <button className="button small" onClick={jump}>
            Edit Runways
          </button>
        ) : poh ? (
          <a
            className="button small"
            href={
              poh.url +
              "#page=" +
              poh.pages[hasStockTable(job, "departure") ? 0 : 1]
            }
            target="_blank"
            rel="noreferrer"
          >
            {job.a.id.toUpperCase()} POH ↗
          </a>
        ) : (
          <span className="badge">Physics model</span>
        )}
      </div>
      {poh ? (
        <p className="muted">
          Short field · level, dry runway · 50 ft obstacle.{" "}
          {both
            ? (poh.weights.length === 1 ? "Both ends use" : "Landing uses") +
              " the published " +
              fmt(poh.maximum) +
              " lb case."
            : "The other end uses the physics model for the selected flaps."}
        </p>
      ) : (
        <p className="muted">
          Engineering comparison using the selected installation and editable
          aerodynamic and ground assumptions.
        </p>
      )}
      <div className="strip-pair">
        {card("departure")}
        {card("arrival")}
      </div>
      {take.result && land.result && (
        <p className="muted">
          Smallest distance margin ·{" "}
          {take.result.remaining <= land.result.remaining
            ? "Takeoff"
            : "Landing"}
        </p>
      )}
      {!compact && (take.result || land.result) && (
        <Sensitivity
          job={job}
          units={units}
          strips={strips}
          take={take.result}
          land={land.result}
        />
      )}
      {!compact && (
        <div className="sweep-key">
          Green · ground roll　 Blue · airborne distance　 Amber · margin　
          Vertical line · runway end
        </div>
      )}
    </section>
  );
}

type RunResult = ReturnType<typeof runway> | null;
function Sensitivity({
  job,
  units,
  strips,
  take,
  land,
}: {
  job: Setup;
  units: Units;
  strips: Runways;
  take: RunResult;
  land: RunResult;
}) {
  const [open, expand] = useState(false);
  const [axis, choose] = useState("density");
  const u = displayUnits(units);
  const byMass = axis === "weight";

  const plots = useMemo(() => {
    if (!open) return [];
    return (["departure", "arrival"] as const).flatMap((end) => {
      const poh = hasStockTable(job, end) ? handbook(job.a.id) : null;
      const r = end === "departure" ? take : land;
      if (
        !r ||
        (byMass && poh && (end === "arrival" || poh.weights.length < 2))
      )
        return [];
      const strip = strips[end];
      const min = byMass
        ? poh
          ? poh.weights[0] * U.lb
          : Math.max(job.s.emptyMassKg, job.a.maxMassKg * 0.6)
        : poh
          ? 0
          : Math.max(-70, r.temperature - 20);
      const max = byMass
        ? job.a.maxMassKg
        : poh
          ? 40
          : Math.min(60, r.temperature + 20);
      const points = [];
      for (let i = 0; i <= 20; i++) {
        const input = min + ((max - min) * i) / 20;
        try {
          const test = runway(
            job,
            end,
            byMass ? strip : { ...strip, temperature: input },
            byMass ? input : r.mass,
          );
          points.push({
            x: byMass ? input / u.mass : test.at.densityAltitudeM / u.altitude,
            y: test.planned / u.altitude,
          });
        } catch {
          if (points.length) break;
        }
      }
      if (points.length < 2) return [];
      const name = end === "departure" ? "Takeoff" : "Landing";
      const color =
        end === "departure" ? "var(--climb-line)" : "var(--arrival-line)";
      return [
        { points, name, color },
        {
          points: [points[0], points[points.length - 1]].map(({ x }) => ({
            x,
            y: strip.length / u.altitude,
          })),
          color,
          name: name + " available",
          dashed: true,
        },
      ];
    });
  }, [open, byMass, take, land, job, strips, u.altitude, u.mass]);
  return (
    <details
      className="input-details"
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>Runway Sensitivity</summary>
      {open && (
        <>
          <select
            aria-label="Runway sensitivity axis"
            value={axis}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="density">Density altitude</option>
            <option value="weight">Weight</option>
          </select>
          <p className="muted">
            {byMass
              ? "Fixed weather. Single-weight tables are omitted."
              : "Varies local dry-air temperature at fixed field pressure and wind."}{" "}
            Distances include the selected margin.
          </p>
          {plots.length ? (
            <Chart
              series={plots}
              xLabel={
                byMass
                  ? "Weight (" + u.massName + ")"
                  : "Density altitude (" + u.altitudeName + ")"
              }
              yLabel={"Required distance (" + u.altitudeName + ")"}
            />
          ) : (
            <p className="muted">No supported interval for this selection.</p>
          )}
        </>
      )}
    </details>
  );
}
