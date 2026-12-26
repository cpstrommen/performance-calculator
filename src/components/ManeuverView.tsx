import { useMemo, useState } from "react";
import {
  contours,
  energyGrid,
  loadDiagram,
  limitDefaults,
  maneuverPoint,
  turnGeometry,
  type Limits,
} from "../core/maneuver";
import type { Setup } from "../core/runway";
import type { analyze } from "../core/performance";
import type { polarData } from "../core/polar";
import type { Units } from "../core/types";
import { U } from "../core/units";
import { Chart, type Series } from "./Chart";
import { NumberField, Metric } from "./Fields";
import { displayUnits, fmt } from "./PerformanceView";

type Props = Setup & {
  units: Units;
  r: NonNullable<ReturnType<typeof analyze>["result"]>;
  polar: ReturnType<typeof polarData>;
};
const green = "var(--climb-line)",
  amber = "var(--arrival-line)",
  blue = "var(--accent)";
export function ManeuverView(props: Props) {
  const { a, s, r, units, polar } = props;
  const u = displayUnits(units);
  const [limits, edit] = useState(() => limitDefaults(a, s));
  const [mode, choose] = useState("rate");
  const [refLoad, reference] = useState(2);
  const [radius, setRadius] = useState(500);
  const valid =
    limits.positive > 1 &&
    limits.negative < 0 &&
    limits.negativeCL < 0 &&
    limits.slope > 0 &&
    limits.gust >= 0 &&
    limits.flap > 0 &&
    limits.flapCL > 0 &&
    (!Number.isFinite(limits.flapSpeed) || limits.flapSpeed > 0) &&
    (!Number.isFinite(limits.vc) || limits.vc > 0) &&
    (!Number.isFinite(limits.vd) || limits.vd > (limits.vc || 0));
  const values = valid ? limits : limitDefaults(a, s);
  const vn = loadDiagram(a, r, values, s);
  const rows = polar.rows.map((p) =>
    maneuverPoint(p, values.positive, r.model.clMax),
  );
  const sustained = rows.flatMap((row) => (row.steady ? [row.steady] : []));
  const field = (key: keyof Limits, label: string, scale = 1, unit = "") => (
    <NumberField
      label={label}
      unit={unit}
      value={limits[key] / scale}
      onChange={(n) => edit({ ...limits, [key]: n * scale })}
    />
  );
  function line(
    name: string,
    color: string,
    get: (d: (typeof rows)[number]) => number | undefined | null,
    dashed = false,
  ): Series {
    return {
      name,
      color,
      dashed,
      points: rows.flatMap((p) => {
        const value = get(p);
        return value != null && Number.isFinite(value)
          ? [{ x: p.speed / u.speed, y: value }]
          : [];
      }),
    };
  }
  const plots: Record<string, { label: string; series: Series[] }> = {
    rate: {
      label: "Turn rate (°/s)",
      series: [
        line("Instantaneous", blue, (p) => p.now?.rate),
        line("Sustained", green, (p) => p.steady?.rate),
        line(
          fmt(refLoad, 1) + " g",
          amber,
          (p) =>
            refLoad >= 1 && refLoad <= p.instant
              ? turnGeometry(p.speed, refLoad)?.rate
              : null,
          true,
        ),
        line(
          "Fixed radius",
          "var(--muted)",
          (p) =>
            radius > 0 &&
            Math.hypot(1, p.speed ** 2 / (radius * U.g)) <= p.instant
              ? (180 * p.speed) / (Math.PI * radius)
              : null,
          true,
        ),
      ],
    },
    load: {
      label: "Load factor (g)",
      series: [
        line("Instantaneous", blue, (p) => p.instant),
        line("Sustained", green, (p) => (p.steady ? p.sustained : null)),
      ],
    },
    power: {
      label: "Specific excess power (" + u.climbName + ")",
      series: [
        line("Level", green, (p) => (p.ps === null ? null : p.ps / u.climb)),
        line("At reference load", amber, (p) => {
          if (p.ps === null || !(refLoad >= 1) || refLoad > p.instant)
            return null;
          const drag = polar.rows[rows.indexOf(p)].induced;
          return (
            (p.ps -
              ((refLoad ** 2 - 1) * drag * p.speed) / (r.load.massKg * U.g)) /
            u.climb
          );
        }),
      ],
    },
  };
  const plot = plots[mode];
  function curve(
    name: string,
    color: string,
    key: "positive" | "negative" | "up" | "down" | "flap",
    dashed = false,
  ): Series {
    return {
      name,
      color,
      dashed,
      points: vn.rows.flatMap((row) =>
        row[key] === null ? [] : [{ x: row.speed / u.speed, y: row[key] }],
      ),
    };
  }
  const maxRate = Math.max(...sustained.map((p) => p.rate));
  const corner = vn.corner / Math.sqrt(r.at.densityRatio);
  return (
    <>
      <section className="card analysis-panel">
        <div className="card-heading">
          <h3>Energy–Maneuverability</h3>
          <select
            value={mode}
            aria-label="Maneuver chart"
            onChange={(ev) => choose(ev.target.value)}
          >
            <option value="rate">Turn rate</option>
            <option value="load">Load factor</option>
            <option value="power">Specific excess power</option>
          </select>
        </div>
        <div className="plan-fields">
          {field("positive", "Positive load limit", 1, "g")}
          <NumberField
            label="Reference load"
            value={refLoad}
            onChange={reference}
            unit="g"
          />
          {mode === "rate" && (
            <NumberField
              label="Reference radius"
              value={radius / u.altitude}
              unit={u.altitudeName}
              onChange={(n) => setRadius(n * u.altitude)}
            />
          )}
        </div>
        {valid ? (
          <>
            <Chart
              series={plot.series.filter((l) => l.points.length)}
              xLabel={"TAS (" + u.speedName + ")"}
              yLabel={plot.label}
            />
            <div className="inline-metrics">
              <Metric
                label="Corner TAS"
                value={fmt(corner / u.speed, 1)}
                unit={u.speedName}
              />
              <Metric
                label="Peak Instantaneous"
                value={fmt(
                  Math.max(...rows.map((p) => p.now?.rate ?? -Infinity)),
                  1,
                )}
                unit="°/s"
              />
              <Metric
                label="Peak Sustained"
                value={fmt(maxRate, 1)}
                unit="°/s"
              />
              <Metric
                label="Min. Sustained Radius"
                value={fmt(
                  Math.min(...sustained.map((p) => p.radius)) / u.altitude,
                )}
                unit={u.altitudeName}
              />
            </div>
          </>
        ) : (
          <div className="notice">Check the load and gust inputs below.</div>
        )}
        <p className="muted">
          Instantaneous performance uses the lift and load limits. Sustained
          turns also require enough thrust to balance drag at that load.
        </p>
      </section>
      <Energy {...props} />
      <section className="card analysis-panel">
        <div className="card-heading">
          <h3>V-n & Gust Envelope</h3>
          <button
            className="button small"
            onClick={() => edit(limitDefaults(a, s))}
          >
            Reset Limits
          </button>
        </div>
        <p className="muted">
          {a.id === "c172s"
            ? "C172S normal category at 2,550 lb. The negative load reference is for flaps up."
            : "Editable engineering limits for comparison."}{" "}
          Flap speeds use CAS as an EAS approximation. Enter design speeds to
          add the VC–VD transition. Blank speeds leave the boundaries
          unspecified.
        </p>
        <div className="plan-fields">
          {field("negative", "Negative load limit", 1, "g")}
          {field("negativeCL", "Negative CL limit")}
          {field("slope", "Lift slope", 1, "/rad")}
          {field(
            "gust",
            "Gust velocity",
            units === "metric" ? 1 : U.ft,
            units === "metric" ? "m/s" : "ft/s",
          )}
          {field("vc", "VC · EAS", u.speed, u.speedName)}
          {field("vd", "VD · EAS", u.speed, u.speedName)}
        </div>
        <details className="input-details">
          <summary>Flap Envelope</summary>
          <div className="plan-fields">
            {field("flap", "Flap load limit", 1, "g")}
            {field("flapCL", "Flap CLmax")}
            {field("flapSpeed", "Flap speed · EAS", u.speed, u.speedName)}
          </div>
        </details>
        {!valid ? (
          <div className="notice">
            Check load limits, lift coefficients, gust and design speeds. VD
            must exceed VC.
          </div>
        ) : (
          <>
            <Chart
              xLabel={"EAS (" + u.speedName + ")"}
              yLabel="Load factor (g)"
              series={[
                curve("Positive", green, "positive"),
                curve("Negative", blue, "negative"),
                curve("Gust +", amber, "up", true),
                curve("Gust −", amber, "down", true),
                ...(limits.flapSpeed > 0
                  ? [curve("Flaps", "var(--text)", "flap", true)]
                  : []),
                ...[
                  ["VC", limits.vc],
                  ["VD", limits.vd],
                  ["VNE", vn.vne],
                  ["VFE", vn.vfe],
                ].flatMap(([label, v]) =>
                  typeof v === "number" && v > 0 && v <= vn.upper
                    ? [
                        {
                          name: String(label),
                          dashed: true,
                          color: "var(--muted)",
                          points: [
                            { x: v / u.speed, y: limits.negative },
                            { x: v / u.speed, y: limits.positive },
                          ],
                        },
                      ]
                    : [],
                ),
              ]}
            />
            <div className="inline-metrics">
              <Metric
                label="Positive Limit"
                value={fmt(limits.positive, 2)}
                unit="g"
              />
              <Metric
                label="Corner EAS"
                value={fmt(
                  vn.corner > vn.upper ? null : vn.corner / u.speed,
                  1,
                )}
                unit={u.speedName}
              />
              <Metric label="Gust Alleviation" value={fmt(vn.kg, 3)} />
              {Number.isFinite(vn.vne) && (
                <Metric
                  label="VNE Equivalent"
                  value={fmt(vn.vne / u.speed, 1)}
                  unit={u.speedName}
                />
              )}
            </div>
          </>
        )}
      </section>
    </>
  );
}

function Energy(props: Props) {
  const { a, stock, engine, s, r, units } = props;
  const u = displayUnits(units);
  const [open, toggle] = useState(true);
  const grid = useMemo(
    () => (open ? energyGrid({ a, stock, engine, s }, r) : null),
    [open, a, stock, engine, s, r],
  );
  const [pick, focus] = useState([25, 8]);
  const peaks =
    grid?.rows.map((row) =>
      row.reduce<number>(
        (best, v, i) => (v !== null && (best < 0 || v > row[best]!) ? i : best),
        -1,
      ),
    ) ?? [];
  const peakIndex = peaks[pick[1]];
  const peak = grid?.rows[pick[1]][peakIndex];

  const ps = grid?.rows[pick[1]][pick[0]];
  const levels = [-1000, -500, 0, 500, 1000, 2000, 3000];
  return (
    <details
      className="card analysis-panel"
      open={open}
      onToggle={(ev) => toggle(ev.currentTarget.open)}
    >
      <summary>Specific Excess Power by Altitude</summary>
      {grid ? (
        <>
          <p className="muted">
            Full available power · solid line at zero · dots at peak excess
            power. Contours in {u.climbName} at{" "}
            {levels
              .map((n) =>
                fmt((n * U.ft) / 60 / u.climb, units === "metric" ? 1 : 0),
              )
              .join(", ")}
            . Select a point to inspect.
          </p>
          <svg
            className="energy-map"
            viewBox="0 0 740 340"
            role="img"
            aria-label="Specific excess power contours by TAS and altitude"
            tabIndex={0}
            onKeyDown={(ev) => {
              const offsets: Record<string, number[]> = {
                ArrowLeft: [-1, 0],
                ArrowRight: [1, 0],
                ArrowUp: [0, 1],
                ArrowDown: [0, -1],
              };
              const delta = offsets[ev.key];
              if (delta) {
                ev.preventDefault();
                focus([
                  Math.min(60, Math.max(0, pick[0] + delta[0])),
                  Math.min(30, Math.max(0, pick[1] + delta[1])),
                ]);
              }
            }}
            onPointerDown={(ev) => {
              const bb = ev.currentTarget.getBoundingClientRect();
              const x = Math.round(
                (((ev.clientX - bb.left) * 740) / bb.width - 70) / 10.5,
              );
              const y = Math.round(
                (282 - ((ev.clientY - bb.top) * 340) / bb.height) / 8.8,
              );
              if (x >= 0 && x <= 60 && y >= 0 && y <= 30) focus([x, y]);
            }}
          >
            <g transform="translate(70 282) scale(10.5 -8.8)">
              {grid.rows.map((row, i) =>
                row.map((v, j) =>
                  v === null ? null : (
                    <rect
                      key={i + "-" + j}
                      x={j - 0.5}
                      y={i - 0.5}
                      width="1.03"
                      height="1.03"
                      fill={v >= 0 ? green : amber}
                      opacity={0.08 + 0.55 * Math.min(1, Math.abs(v) / 10)}
                    />
                  ),
                ),
              )}
              {levels.map((n) => (
                <path
                  key={n}
                  d={contours(grid, (n * U.ft) / 60)
                    .map(
                      ([x, y, X, Y]) => "M" + x + " " + y + "L" + X + " " + Y,
                    )
                    .join(" ")}
                  stroke={n ? "var(--muted)" : "var(--text)"}
                  strokeWidth={n ? 0.1 : 0.23}
                  strokeDasharray={n ? ".35 .25" : undefined}
                  fill="none"
                />
              ))}
              {peaks.map((x, y) =>
                x < 0 ? null : (
                  <circle key={y} cx={x} cy={y} r=".16" fill="var(--accent)" />
                ),
              )}
              <circle
                cx={pick[0]}
                cy={pick[1]}
                r=".55"
                stroke="var(--text)"
                fill="var(--panel)"
                strokeWidth=".2"
              />
            </g>
            <g fontSize="13" fill="currentColor">
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <g key={i}>
                  <text x={70 + 105 * i} y="307" textAnchor="middle">
                    {fmt(grid.speeds[i * 10] / u.speed)}
                  </text>
                  <text x="59" y={286 - 44 * i} textAnchor="end">
                    {fmt(grid.levels[i * 5] / u.altitude)}
                  </text>
                </g>
              ))}
              <text x="385" y="332" textAnchor="middle">
                TAS ({u.speedName})
              </text>
              <text x="70" y="13">
                {u.altitudeName} MSL
              </text>
            </g>
          </svg>
          <div className="inline-metrics">
            <Metric
              label="TAS"
              value={fmt(grid.speeds[pick[0]] / u.speed, 1)}
              unit={u.speedName}
            />
            <Metric
              label="Altitude"
              value={fmt(grid.levels[pick[1]] / u.altitude)}
              unit={u.altitudeName}
            />
            <Metric
              label="Excess Power / Weight"
              value={fmt(ps == null ? null : ps / u.climb, 1)}
              unit={u.climbName}
            />
            <Metric
              label="Peak at This Altitude"
              value={fmt(peak == null ? null : peak / u.climb, 1)}
              unit={u.climbName}
            />
            <Metric
              label="TAS at Peak"
              value={fmt(
                peakIndex < 0 ? null : grid.speeds[peakIndex] / u.speed,
                1,
              )}
              unit={u.speedName}
            />
            <Metric
              label="Level Acceleration"
              value={fmt(
                ps == null ? null : (ps * U.g) / grid.speeds[pick[0]],
                2,
              )}
              unit="m/s²"
            />
          </div>
        </>
      ) : (
        open && (
          <div className="notice">
            A continuous shaft-power model is required.
          </div>
        )
      )}
    </details>
  );
}
