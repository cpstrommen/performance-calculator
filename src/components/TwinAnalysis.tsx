import { useMemo, useState } from "react";
import {
  crossing,
  driftDown,
  twinPoint,
  type Failure,
  type PropState,
} from "../core/twin";
import type { Setup } from "../core/runway";
import type { analyze } from "../core/performance";
import type { Units } from "../core/types";
import { U } from "../core/units";
import { Chart } from "./Chart";
import { NumberField, Metric } from "./Fields";
import { displayUnits, fmt, time } from "./PerformanceView";
type Props = Setup & {
  units: Units;
  r: NonNullable<ReturnType<typeof analyze>["result"]>;
};
const names: PropState[] = ["Feathered", "Stopped", "Windmilling"];
export function TwinAnalysis({ a, engine, stock, s, r, units }: Props) {
  const u = displayUnits(units);
  const [showDrift, show] = useState(false);
  const [side, change] = useState("Left");
  const [axis, choose] = useState("altitude");
  const center = a.id.includes("337");
  const [failure, edit] = useState<Failure>({
    state: "Feathered",
    rudderCd: center ? 0 : 0.003,
    windmill: 0.15,
    thrustArm: center ? 0 : NaN,
    controlSpeed: NaN,
    rudderMoment: NaN,
    power: 1,
  });
  const metric = units === "metric";
  const torque = metric ? 1 : U.lb * U.g * U.ft,
    tu = metric ? "N·m" : "lbf·ft";
  const rows = useMemo(() => {
    const job = { a, engine, stock, s },
      mass = r.load.massKg;
    const heights = Array.from({ length: 31 }, (_, i) => i * 1000 * U.ft);
    const altitude = heights.map((h) =>
      twinPoint(job, r.model, mass, h, failure),
    );
    const minMass = Math.max(0.55 * a.maxMassKg, s.emptyMassKg);
    const masses = Array.from(
      { length: 16 },
      (_, i) => minMass + ((Math.max(mass, a.maxMassKg) - minMass) * i) / 15,
    );
    const weights = masses.map((m) =>
      twinPoint(job, r.model, m, s.altitudeM, failure),
    );
    const active = twinPoint(job, r.model, mass, s.altitudeM, failure);
    return { heights, altitude, masses, weights, active };
  }, [a, engine, stock, s, r, failure]);
  const p = rows.active;
  const path = useMemo(
    () =>
      showDrift && p && p.oei < 0
        ? driftDown({ a, s, engine, stock }, r, failure)
        : null,
    [showDrift, p, a, s, engine, stock, r, failure],
  );
  const last = path?.points.at(-1);
  const coord =
    axis === "altitude"
      ? rows.heights.map((h) => h / u.altitude)
      : rows.masses.map((m) => m / u.mass);
  const samples = axis === "altitude" ? rows.altitude : rows.weights;
  const absolute = crossing(rows.altitude, 0);
  const service = crossing(rows.altitude, (50 * U.ft) / 60);
  const field = (
    key: Exclude<keyof Failure, "state">,
    label: string,
    scale = 1,
    unit = "",
  ) => (
    <NumberField
      label={label}
      value={failure[key] / scale}
      unit={unit}
      onChange={(n) => edit({ ...failure, [key]: n * scale })}
    />
  );
  const moment =
    p && Number.isFinite(p.moment)
      ? p.moment * (side === "Left" ? -1 : 1)
      : null;
  if (
    s.manualPowerW !== null ||
    s.manualFuelM3s !== null ||
    engine.kind === "jet"
  )
    return (
      <div className="card">
        Multi-Engine Performance requires a continuous shaft power and fuel
        model.
      </div>
    );
  return (
    <section className="card analysis-panel twin-performance">
      <div className="card-heading">
        <h3>Multi-Engine Performance</h3>
        <select
          aria-label="Engine-out chart"
          value={axis}
          onChange={(ev) => choose(ev.target.value)}
        >
          <option value="altitude">Climb vs altitude</option>
          <option value="mass">Climb vs weight</option>
        </select>
      </div>
      <div className="plan-fields">
        <div className="field">
          <label htmlFor="failed-side">Failed engine</label>
          <select
            id="failed-side"
            value={side}
            onChange={(ev) => change(ev.target.value)}
          >
            <option value="Left">{center ? "Front" : "Left"}</option>
            <option value="Right">{center ? "Rear" : "Right"}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="failed-prop">Failed propeller</label>
          <select
            id="failed-prop"
            value={failure.state}
            onChange={(ev) =>
              edit({ ...failure, state: ev.target.value as PropState })
            }
          >
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </div>
        {field("power", "Remaining engine output", 0.01, "% available")}
        {failure.state === "Windmilling" &&
          field(
            "windmill",
            "Windmilling drag area",
            metric ? 1 : U.ft ** 2,
            metric ? "m²" : "ft²",
          )}
      </div>
      <details className="input-details">
        <summary>Asymmetry & Control</summary>
        <div className="plan-fields">
          {field("rudderCd", "Added trim CD")}
          {field(
            "controlSpeed",
            "Control speed floor",
            u.speed,
            u.speedName + " EAS",
          )}
          {!center && (
            <>
              {field(
                "thrustArm",
                "Lateral engine offset",
                u.altitude,
                u.altitudeName,
              )}
              {field("rudderMoment", "Available yaw moment", torque, tu)}
            </>
          )}
        </div>
        <p className="muted">
          The control floor and maximum opposing moment are optional aircraft
          inputs. Symmetric thrust and drag give equal climb rates for either
          side.
        </p>
      </details>
      {p ? (
        <>
          <Chart
            series={(
              [
                ["both", "All engines", "var(--climb-line)"],
                ["oei", "One engine operating", "var(--arrival-line)"],
              ] as const
            ).map(([k, name, color]) => ({
              name,
              color,
              points: samples.flatMap((v, i) =>
                v ? [{ x: coord[i], y: v[k] / u.climb }] : [],
              ),
            }))}
            xLabel={
              axis === "altitude"
                ? "Altitude (" + u.altitudeName + " MSL)"
                : "Weight (" + u.massName + ")"
            }
            yLabel={"Best climb rate (" + u.climbName + ")"}
          />
          <div className="inline-metrics">
            <Metric
              label="One-Engine Rate"
              value={fmt(p.oei / u.climb, 1)}
              unit={u.climbName}
            />
            <Metric
              label="Best-Rate TAS"
              value={fmt(p.speed / u.speed, 1)}
              unit={u.speedName}
            />
            <Metric
              label="Gradient"
              value={fmt(p.gradient * 100, 2)}
              unit="%"
            />
            <Metric
              label="Service Ceiling"
              value={fmt(service === null ? null : service / u.altitude)}
              unit={u.altitudeName}
            />
            <Metric
              label="Absolute Ceiling"
              value={fmt(absolute === null ? null : absolute / u.altitude)}
              unit={u.altitudeName}
            />
          </div>
          <div className="inline-metrics">
            <Metric
              label="Operating Engine Flow"
              value={fmt(p.flow / u.flow, 1)}
              unit={u.flowName}
            />
            <Metric
              label="Fuel Time after Reserve"
              value={time(Math.max(0, s.fuelM3 / p.flow - s.reserveSeconds))}
            />
            <Metric
              label="Added Drag Area"
              value={fmt(p.area / (metric ? 1 : U.ft ** 2), 3)}
              unit={metric ? "m²" : "ft²"}
            />
            <Metric
              label="Yaw Moment"
              value={fmt(moment === null ? null : moment / torque)}
              unit={tu}
            />
            {moment !== null && failure.rudderMoment > 0 && (
              <Metric
                label="Moment Margin"
                value={fmt((failure.rudderMoment - Math.abs(moment)) / torque)}
                unit={tu}
              />
            )}
          </div>
          {moment !== null &&
            failure.rudderMoment > 0 &&
            Math.abs(moment) > failure.rudderMoment && (
              <p className="notice">
                Required yaw moment exceeds the entered control authority. The
                rate calculation assumes trim is possible.
              </p>
            )}
          {p.oei < 0 && (
            <details
              className="input-details"
              onToggle={(ev) => show(ev.currentTarget.open)}
            >
              <summary>Drift-Down Profile</summary>
              <div className="notice">
                Drift-down at this weight and altitude.{" "}
                {absolute !== null
                  ? "Fixed-weight zero climb near " +
                    fmt(absolute / u.altitude) +
                    " " +
                    u.altitudeName +
                    " MSL."
                  : "No level-off crossing in the sampled range."}
              </div>
              {path && last && (
                <>
                  {path.points.length > 1 && (
                    <Chart
                      showLegend={false}
                      series={[
                        {
                          name: "Drift-down",
                          color: "var(--arrival-line)",
                          points: path.points.map((p) => ({
                            x: p.elapsed / 60,
                            y: p.height / u.altitude,
                          })),
                        },
                      ]}
                      xLabel="Elapsed time (min)"
                      yLabel={"Altitude (" + u.altitudeName + " MSL)"}
                    />
                  )}
                  <div className="inline-metrics">
                    <Metric label="Elapsed" value={time(last.elapsed)} />
                    <Metric
                      label="Ground Distance"
                      value={fmt(last.distance / u.distance, 1)}
                      unit={u.distanceName}
                    />
                    <Metric
                      label="End Altitude"
                      value={fmt(last.height / u.altitude)}
                      unit={u.altitudeName}
                    />
                    <Metric
                      label="Fuel Burn"
                      value={fmt(last.burn / u.volume, 1)}
                      unit={u.volumeName}
                    />
                  </div>
                  <p className="muted">
                    {path.stop}. Uses best-rate speed, changing fuel weight and
                    along-track wind. No terrain or obstacle model.
                  </p>
                </>
              )}
            </details>
          )}
        </>
      ) : (
        <div className="notice">
          Check available power, control speed and drag inputs.
        </div>
      )}
      <p className="muted">
        Engineering comparison at the selected weight and altitude. Service
        ceiling uses 50 ft/min. A blank ceiling indicates no crossing through
        30,000 ft.{" "}
        {failure.controlSpeed > 0
          ? "Entered control floor applied."
          : "Minimum control speed is unspecified."}
      </p>
    </section>
  );
}
