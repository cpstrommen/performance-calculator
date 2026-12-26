import { DragView } from "./DragView";
import { ManeuverView } from "./ManeuverView";
import { flowProperties } from "../core/e6b";
import { useState } from "react";
import type { Aircraft, Engine, Scenario, Units } from "../core/types";
import { analyze, stallEAS, turn } from "../core/performance";
import { polarData } from "../core/polar";
import { U } from "../core/units";
import { displayUnits, fmt } from "./PerformanceView";
import { Chart } from "./Chart";
import { Metric, NumberField } from "./Fields";

export function AerodynamicsView({
  a,
  engine,
  stock,
  s,
  set,
  units,
  analysis,
}: {
  a: Aircraft;
  engine: Engine;
  stock: Engine;
  s: Scenario;
  set: (patch: Partial<Scenario>) => void;
  units: Units;
  analysis: ReturnType<typeof analyze>;
}) {
  const [draftBank, editBank] = useState<number | null>(null);
  const [mode, setMode] = useState("drag");
  const u = displayUnits(units);
  const r = analysis.result;
  if (!r)
    return (
      <div className="notice error" role="alert">
        {analysis.errors.join(" ")}
      </div>
    );
  const p = r.point;
  const chord = a.wingAreaM2 / a.spanM;
  const flow =
    p && flowProperties(p.speedMs, r.at.density, r.at.temperatureK, chord);
  const polar = polarData(a, engine, s, r);
  const force = units === "metric" ? 1 : U.lb * U.g;
  const forceName = units === "metric" ? "N" : "lbf";
  const speedLabel = "TAS (" + u.speedName + ")";
  type Row = (typeof polar.rows)[number];
  function curve(
    name: string,
    color: string,
    y: (row: Row) => number | null,
    x: (row: Row) => number = (row) => row.speed / u.speed,
  ) {
    return {
      name,
      color,
      points: polar.rows.flatMap((row) => {
        const value = y(row);
        return value === null ? [] : [{ x: x(row), y: value }];
      }),
    };
  }
  const modes = {
    drag: {
      title: "Drag",
      unit: forceName,
      lines: [
        curve("Total", "var(--accent)", (d) => d.drag / force),
        curve("Induced", "var(--arrival-line)", (d) => d.induced / force),
        curve("Parasite", "var(--climb-line)", (d) => d.parasite / force),
      ],
    },
    power: {
      title: "Power",
      unit: u.powerName,
      lines: [
        curve("Required", "var(--accent)", (d) => d.power / u.power),
        curve("Propulsive at full power", "var(--climb-line)", (d) =>
          d.thrust === null ? null : (d.thrust * d.speed) / u.power,
        ),
      ],
    },
    thrust: {
      title: "Thrust",
      unit: forceName,
      lines: [
        curve("Required", "var(--accent)", (d) => d.drag / force),
        curve("Available", "var(--climb-line)", (d) =>
          d.thrust === null ? null : d.thrust / force,
        ),
        curve("Excess", "var(--arrival-line)", (d) =>
          d.thrust === null ? null : (d.thrust - d.drag) / force,
        ),
      ],
    },
    glide: {
      title: "Glide ratio",
      unit: "L/D",
      lines: [curve("Lift / drag", "var(--climb-line)", (d) => d.cl / d.cd)],
    },
    sink: {
      title: "Sink rate",
      unit: u.climbName,
      lines: [curve("Sink", "var(--arrival-line)", (d) => d.sink / u.climb)],
    },
    polar: {
      title: "Drag polar",
      unit: "CL",
      lines: [
        curve(
          "Lift coefficient",
          "var(--accent)",
          (d) => d.cl,
          (d) => d.cd,
        ),
      ],
    },
  };
  const plot = modes[mode as keyof typeof modes];
  const turning = p && draftBank === null ? turn(p.speedMs, s.bankDeg) : null;
  const bankStall =
    r && turning
      ? stallEAS(r.load.massKg, a, r.model, turning.loadFactor)
      : null;

  return (
    <div className="aero-view">
      <div className="section-heading">
        <h2>Aerodynamics</h2>
        <span className="badge">
          {fmt(s.altitudeM / u.altitude)} {u.altitudeName} MSL ·{" "}
          {fmt(r.load.massKg / u.mass)} {u.massName}
        </span>
      </div>
      <div className="card plot-card">
        <div className="card-heading">
          <h3>Aerodynamic Polars</h3>
          <select
            aria-label="Polar chart"
            style={{ width: "auto" }}
            value={mode}
            onChange={(ev) => setMode(ev.target.value)}
          >
            {Object.entries(modes).map(([id, m]) => (
              <option key={id} value={id}>
                {m.title}
              </option>
            ))}
          </select>
        </div>
        <div className="inline-metrics">
          <Metric label="Aspect Ratio" value={fmt(r.model.aspectRatio, 2)} />
          <Metric
            label="Wing Loading"
            value={fmt(
              (r.load.massKg / u.mass / a.wingAreaM2) *
                (units === "metric" ? 1 : U.ft ** 2),
              1,
            )}
            unit={units === "metric" ? "kg/m²" : "lb/ft²"}
          />
          <Metric label="Oswald Efficiency" value={fmt(s.oswald, 2)} />
          <Metric label="Zero-Lift CD" value={fmt(r.model.cd0, 4)} />
          <Metric
            label="Flat Plate Area"
            value={fmt(
              (r.model.cd0 * a.wingAreaM2) /
                (units === "metric" ? 1 : U.ft ** 2),
              2,
            )}
            unit={units === "metric" ? "m²" : "ft²"}
          />
        </div>
        <Chart
          series={plot.lines.filter((l) => l.points.length)}
          xLabel={mode === "polar" ? "Drag coefficient (CD)" : speedLabel}
          yLabel={
            mode === "polar"
              ? "Lift coefficient (CL)"
              : plot.title + " (" + plot.unit + ")"
          }
          digits={mode === "polar" ? 3 : 1}
        />
        {flow && engine.kind !== "jet" && (
          <div className="inline-metrics cruise-polar">
            <Metric
              label="Rated Power Loading"
              value={fmt(
                r.load.massKg /
                  u.mass /
                  ((engine.ratedPowerW * (a.engineCount ?? 1)) / u.power),
                2,
              )}
              unit={u.massName + "/" + u.powerName}
            />
            <Metric
              label="Cruise Dynamic Pressure"
              value={fmt(flow.dynamicPressure / u.pressure, 3)}
              unit={u.pressureName}
            />
            <Metric
              label="Mean Chord (Area / Span)"
              value={fmt(chord / u.altitude, 2)}
              unit={u.altitudeName}
            />
            <Metric
              label="Cruise Reynolds Number"
              value={fmt(flow.reynolds / 1e6, 2)}
              unit="million"
            />
          </div>
        )}
      </div>
      <ManeuverView
        key={a.id + s.flapPosition}
        {...{ a, stock, s, engine, r, units, polar }}
      />
      <div className="two-cards">
        <div className="card">
          <div className="card-heading">
            <div>
              <h3>Glide & Minimum Power</h3>
            </div>
          </div>
          <div className="inline-metrics">
            <Metric
              label={
                s.flapPosition !== "auto"
                  ? "Configured L/D Max"
                  : s.gearDown
                    ? "Gear Down L/D Max"
                    : "Clean Polar L/D Max"
              }
              value={fmt(r?.glide.ratio, 1)}
              unit=": 1"
            />
            <Metric
              label="Speed at L/D Max"
              value={fmt(r ? r.glide.speedMs / u.speed : null)}
              unit={u.speedName}
            />
            <Metric
              label="Min. Sink TAS"
              value={fmt(polar.minimum.speed / u.speed, 1)}
              unit={u.speedName}
            />
            <Metric
              label="Minimum Sink"
              value={fmt(polar.minimum.sink / u.climb, 1)}
              unit={u.climbName}
            />
            <Metric
              label="Minimum Power"
              value={fmt(polar.minimum.power / u.power, 1)}
              unit={u.powerName}
            />
          </div>
          <p className="muted">
            Stopped/windmilling propeller drag is excluded.
          </p>
          {a.id === "m20e" && (
            <p className="reference-note">
              M20E manual reference: 10.3:1 windmilling at 105 mph IAS; 12.7:1
              stopped at 100 mph IAS, 2575 lb.
            </p>
          )}
        </div>
        <div className="card">
          <div className="card-heading">
            <div>
              <h3>Turn Performance</h3>
            </div>
          </div>
          <NumberField
            label="Bank angle"
            value={draftBank ?? s.bankDeg}
            hint={
              draftBank === null
                ? undefined
                : "Enter a bank angle from 0 to 60°."
            }
            onChange={(bankDeg) => {
              if (!(bankDeg >= 0 && bankDeg <= 60)) return editBank(bankDeg);
              editBank(null);
              set({ bankDeg });
            }}
            unit="deg"
            min={0}
            max={60}
          />
          <div className="inline-metrics">
            <Metric
              label="Turn Rate"
              value={fmt(turning?.rateDegS, 1)}
              unit="°/s"
            />
            <Metric
              label="Load Factor"
              value={fmt(turning?.loadFactor, 2)}
              unit="g"
            />
            <Metric
              label="Turn Radius"
              value={fmt(turning ? turning.radiusM : null)}
              unit="m"
            />
            <Metric
              label="Stall EAS at Bank"
              value={fmt(bankStall ? bankStall / u.speed : null)}
              unit={u.speedName}
            />
          </div>
        </div>
      </div>
      <DragView
        key={"drag:" + a.id}
        job={{ a, s, engine, stock }}
        {...{ r, units, set }}
      />
    </div>
  );
}
