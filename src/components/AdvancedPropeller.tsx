import { useState } from "react";
import { bladeDistribution, propellers } from "../core/propeller";
import { propulsionAt } from "../core/propulsion";
import type { Atmosphere, Engine, Scenario, Units } from "../core/types";
import { U } from "../core/units";
import { Chart, type Series } from "./Chart";
import { fmt, displayUnits } from "./PerformanceView";
import { Metric, NumberField } from "./Fields";

type Sample = NonNullable<ReturnType<typeof propulsionAt>>;
interface Props {
  s: Scenario;
  at: Atmosphere;
  engine: Engine;
  curve: Sample[];
  sample: Sample;
  units: Units;
}
export function AdvancedPropeller(props: Props) {
  const [open, expand] = useState(false);
  return (
    <details
      className="card advanced-prop"
      onToggle={(ev) => expand(ev.currentTarget.open)}
    >
      <summary>Advanced Propeller Analysis</summary>
      {open && <PropellerPlots {...props} />}
    </details>
  );
}

function PropellerPlots({ s, engine, at, curve, sample, units }: Props) {
  const [metric, select] = useState("thrust");
  const [height, editHeight] = useState(NaN);
  const u = displayUnits(units);
  const si = units === "metric";
  const force = si ? 1 : U.lb * U.g,
    torque = si ? 1 : force * U.ft;
  const forceName = si ? "N" : "lbf";
  const prop = propellers.find((p) => p.id === s.propellerId)!;
  const rows = bladeDistribution(s, at, sample);
  const governor =
    s.propControl === "constant-speed" || s.propControl === "variable-pitch";
  const choices = {
    thrust: "Blade thrust",
    torque: "Blade torque",
    mach: "Local Mach",
    coeff: "Thrust & power coefficients",
    diameter: "Static thrust vs diameter",
    ...(governor
      ? {
          rpm: "Thrust vs governor RPM",
          efficiency: "Efficiency vs governor RPM",
          pitch: "Best-thrust pitch vs TAS",
        }
      : {}),
  };
  const active = metric in choices ? metric : "thrust";
  const series: Series[] = [];
  function line(
    name: string,
    points: Series["points"],
    color = "var(--climb-line)",
  ) {
    series.push({ name, points, color });
  }
  let xLabel = "Radius (%)",
    yLabel = "",
    caption = "";
  if (active === "coeff") {
    xLabel = "Advance ratio J";
    yLabel = "Coefficient";
    line(
      "Thrust Cₜ",
      curve.map((row) => ({ x: row.advanceRatio, y: row.ct })),
    );
    line(
      "Power Cₚ",
      curve.map((row) => ({ x: row.advanceRatio, y: row.cp })),
      "var(--arrival-line)",
    );
    caption =
      "Operating coefficients along the airspeed sweep. RPM and pitch follow the selected control mode.";
  } else if (active === "diameter") {
    xLabel = "Diameter (" + u.diameterName + ")";
    yLabel = "Static thrust (" + forceName + ")";
    const d = s.propDiameterM;
    const min = Math.max(0.5, 0.8 * d),
      max = Math.min(4, 1.2 * d);
    line(
      "Static thrust",
      Array.from({ length: 61 }, (_, i) => {
        const propDiameterM = min + (i / 60) * (max - min);
        const point = propulsionAt(engine, { ...s, propDiameterM }, at, 0)!;
        return { x: propDiameterM / u.diameter, y: point.thrustN / force };
      }),
    );
    caption =
      "Zero airspeed at the current altitude and power request. Geometry scales with diameter.";
  } else if (active === "pitch") {
    xLabel = "TAS (" + u.speedName + ")";
    yLabel = "Pitch at 75% radius (°)";
    line(
      "Best thrust",
      curve.flatMap((row) => {
        const probe = propulsionAt(
          engine,
          {
            ...s,
            objective: "optimized",
            powerFraction: row.target / engine.ratedPowerW,
          },
          at,
          row.speedMs,
        );
        return probe?.state === "Optimized"
          ? [{ x: row.speedMs / u.speed, y: probe.pitchDeg }]
          : [];
      }),
    );
    caption =
      "Best thrust at the requested power within the selected pitch and RPM limits. Stops are excluded.";
  } else if (active === "rpm" || active === "efficiency") {
    xLabel = "Governor request (rpm)";
    yLabel = active === "rpm" ? "Thrust (" + forceName + ")" : "Efficiency (%)";
    const max = Math.min(6000, s.engineMaxRPM / s.reductionRatio);
    line(
      choices[active]!,
      Array.from({ length: 61 }, (_, i) => {
        const propRPM = Math.max(300, max * (0.5 + i / 120));
        const point = propulsionAt(
          engine,
          {
            ...s,
            objective: "selected",
            powerFraction: sample.target / engine.ratedPowerW,
            propRPM,
            propControl: "constant-speed",
          },
          at,
          sample.speedMs,
        )!;
        return {
          x: propRPM,
          y: active === "rpm" ? point.thrustN / force : 100 * point.efficiency,
        };
      }),
    );
    caption =
      "Constant-speed operation at the inspection airspeed. Pitch stops and torque limits can change delivered RPM and power.";
  } else {
    yLabel =
      active === "thrust"
        ? "Ring thrust (" + forceName + ")"
        : active === "torque"
          ? "Ring torque (" + (si ? "N·m" : "lb·ft") + ")"
          : "Mach";
    line(
      "All blades",
      rows.map((r) => ({
        x: r.radius * 100,
        y:
          active === "thrust"
            ? r.thrustN / force
            : active === "torque"
              ? r.torqueNm / torque
              : r.mach,
      })),
    );
    caption =
      "Twelve radial stations across the modeled blade. Forces and torques include all blades on one propeller. Local Mach includes induced axial velocity.";
  }
  return (
    <>
      <div className="card-heading">
        <select
          aria-label="Propeller analysis chart"
          value={active}
          onChange={(ev) => select(ev.target.value)}
        >
          {Object.entries(choices).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <Chart
        series={series}
        xLabel={xLabel}
        yLabel={yLabel}
        digits={active === "mach" || active === "coeff" ? 3 : 1}
      />
      <p className="muted">{caption}</p>
      <div className="inline-metrics">
        <Metric
          label="Inspection TAS"
          value={fmt(sample.speedMs / u.speed, 1)}
          unit={u.speedName}
        />
        <Metric
          label="Catalog Diameter"
          value={fmt(prop.diameterM / u.diameter, 2)}
          unit={u.diameterName}
        />
        <Metric
          label="Selected Diameter"
          value={fmt(s.propDiameterM / u.diameter, 2)}
          unit={u.diameterName}
        />
        <NumberField
          label="Shaft height in ground attitude"
          value={height / u.diameter}
          onChange={(n) => editHeight(n * u.diameter)}
          unit={u.diameterName}
          min={0}
        />
        <Metric
          label="Vertical Disk Clearance"
          value={fmt(
            height >= 0 ? (height - s.propDiameterM / 2) / u.diameter : null,
            2,
          )}
          unit={u.diameterName}
        />
      </div>
    </>
  );
}
