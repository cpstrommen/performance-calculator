import { useMemo, useState } from "react";
import { aircraft, engines } from "../data";
import type { SavedScenario } from "../data";
import type { Aircraft, Engine, Scenario, Units } from "../core/types";
import { analyze, piston, modelSpeedBound } from "../core/performance";
import {
  altitudeSweep,
  propulsionAt,
  speedSweep,
  sweepControls,
} from "../core/propulsion";
import type { propellerSolutions } from "../core/selection";
import { propellers } from "../core/propeller";
import { clamp, U } from "../core/units";
import { Chart } from "./Chart";
import { Metric, NumberField } from "./Fields";
import { displayUnits, fmt, SourceLinks } from "./PerformanceView";

const activeColor = "var(--climb-line)",
  comparisonColor = "var(--cruise-point)",
  limitColor = "var(--arrival-line)";
type Analysis = ReturnType<typeof analyze>;
type Sample = NonNullable<ReturnType<typeof propulsionAt>>;
type AltitudePoint = ReturnType<typeof altitudeSweep>[number];
type Props = {
  a: Aircraft;
  engine: Engine;
  s: Scenario;
  set: (v: Partial<Scenario>) => void;
  units: Units;
  analysis: Analysis;
  pins: SavedScenario[];
  solutions: ReturnType<typeof propellerSolutions>;
};

function pinData(pin?: SavedScenario) {
  if (!pin) return null;
  const s = pin.scenario;
  const a = aircraft.find((row) => row.id === s.aircraftId)!;
  const e = engines.find((row) => row.id === s.engineId)!;
  const stock = engines.find((row) => row.id === a.engineId)!;
  const r = analyze(a, stock, e, s).result;
  if (
    !r?.point ||
    e.kind === "jet" ||
    s.manualPowerW !== null ||
    s.manualFuelM3s !== null
  )
    return null;
  return {
    engine: e,
    s: sweepControls(s, r.point),
    at: r.at,
    cruise: r.point.speedMs,
  };
}

export function PropulsionView(props: Props) {
  const { analysis, engine, s, set } = props;
  if (engine.kind === "jet")
    return (
      <div className="notice" role="status">
        The {engine.name} requires a jet thrust model. Select a piston engine or
        turboprop to inspect shaft and propeller performance.
      </div>
    );
  if (!analysis.result || analysis.result.power === null)
    return (
      <div className="notice error" role="alert">
        {analysis.errors.join(" ") ||
          "No shaft power model for this installation."}
      </div>
    );
  return (
    <>
      {(s.manualFuelM3s !== null || s.manualPowerW !== null) && (
        <div className="notice">
          Manual overrides apply only at cruise.{" "}
          <button
            className="text-button"
            onClick={() => set({ manualPowerW: null, manualFuelM3s: null })}
          >
            Clear overrides and enable sweeps
          </button>
        </div>
      )}
      <Powerplant {...props} result={analysis.result} />
    </>
  );
}

function Powerplant({
  a,
  engine,
  s,
  set,
  units,
  analysis,
  result: r,
  pins,
  solutions,
}: Props & { result: NonNullable<Analysis["result"]> }) {
  const u = displayUnits(units),
    metric = units === "metric";
  const force = metric ? 1 : U.lb * U.g,
    torque = metric ? 1 : force * U.ft;
  const forceUnit = metric ? "N" : "lbf",
    torqueUnit = metric ? "N·m" : "lb·ft";
  const prop = propellers.find((row) => row.id === s.propellerId)!;
  const [speed, setSpeed] = useState<number | null>(null);
  const [engineAxis, setEngineAxis] = useState("power");
  const [propAxis, setPropAxis] = useState("thrust");
  const [comparison, setComparison] = useState<SavedScenario>();
  const pin = comparison && pins.includes(comparison) ? comparison : undefined;
  const ref = useMemo(() => pinData(pin), [pin]);
  const controls = useMemo(() => sweepControls(s, r.point), [s, r.point]);
  const single = s.manualPowerW !== null || s.manualFuelM3s !== null;
  const cruise = r.point?.speedMs;
  const maximumHeight = Math.min(
    11000,
    Math.max(25000 * U.ft, s.altitudeM, ref?.s.altitudeM ?? 0),
  );
  const maxSpeed = Math.min(
    modelSpeedBound(r.at),
    Math.max(
      150 * U.knot,
      speed && Number.isFinite(speed) ? speed : 0,
      Math.ceil(
        (1.25 * Math.max(cruise ?? 0, ref?.cruise ?? 0)) / (25 * U.knot),
      ) *
        25 *
        U.knot,
    ),
  );
  const probeSpeed = single ? cruise : (speed ?? cruise ?? 0);
  const upper = useMemo(
    () => altitudeSweep(engine, controls, maximumHeight),
    [engine, controls, maximumHeight],
  );
  const otherUpper = useMemo(
    () => (ref ? altitudeSweep(ref.engine, ref.s, maximumHeight) : []),
    [ref, maximumHeight],
  );
  const curve = useMemo(
    () => speedSweep(engine, controls, r.at, maxSpeed, cruise),
    [engine, controls, r.at, maxSpeed, cruise],
  );
  const otherCurve = useMemo(
    () =>
      ref
        ? speedSweep(
            ref.engine,
            ref.s,
            ref.at,
            Math.min(maxSpeed, modelSpeedBound(ref.at)),
            ref.cruise,
          )
        : [],
    [ref, maxSpeed],
  );
  const sample =
    probeSpeed !== undefined && probeSpeed >= 0 && probeSpeed <= maxSpeed
      ? propulsionAt(engine, controls, r.at, probeSpeed)
      : null;
  const op =
    cruise !== undefined ? propulsionAt(engine, controls, r.at, cruise) : null;
  const request = (r.point?.requestedFraction ?? s.powerFraction) * 100;
  const sliderValue = clamp(request, 20, 100);
  const count = a.engineCount ?? 1;
  const powerMode = s.objective === "optimized";
  const modes: Record<Scenario["objective"], string> = {
    fast: "Maximum continuous",
    optimized: "Best thrust",
    controls: "RPM & manifold pressure",
    range: "Maximum range",
    endurance: "Maximum endurance",
    selected: "Selected power",
  };
  const choices: Record<
    string,
    { title: string; unit: string; get: (p: Sample) => number; digits?: number }
  > = {
    thrust: { title: "Thrust", unit: forceUnit, get: (p) => p.thrustN / force },
    efficiency: {
      title: "Efficiency",
      unit: "%",
      get: (p) => p.efficiency * 100,
    },
    power: {
      title: "Shaft power",
      unit: u.powerName,
      get: (p) => p.powerW / u.power,
    },
    useful: {
      title: "Thrust power",
      unit: u.powerName,
      get: (p) => p.usefulW / u.power,
    },
    torque: {
      title: "Propeller torque",
      unit: torqueUnit,
      get: (p) => p.propTorqueNm / torque,
    },
    rpm: { title: "Propeller RPM", unit: "rpm", get: (p) => p.rpm },
    pitch: { title: "Blade pitch", unit: "°", get: (p) => p.pitchDeg },
    mach: { title: "Tip Mach", unit: "", get: (p) => p.tipMach, digits: 3 },
    flow: { title: "Fuel flow", unit: u.flowName, get: (p) => p.flow / u.flow },
    j: {
      title: "Advance ratio",
      unit: "",
      get: (p) => p.advanceRatio,
      digits: 3,
    },
    ct: { title: "Thrust coefficient", unit: "", get: (p) => p.ct, digits: 4 },
    cp: { title: "Power coefficient", unit: "", get: (p) => p.cp, digits: 4 },
  };
  const selected = choices[propAxis];
  const pressure = engineAxis === "pressure" && piston(engine);
  const flow = engineAxis === "flow";
  const engineLabel = pressure
    ? "MAP limit (" + u.pressureName + ")"
    : flow
      ? "Fuel flow (" + u.flowName + ")"
      : "Shaft power (" + u.powerName + ")";
  const altitudeLine = (rows: AltitudePoint[], target = false) =>
    rows
      .filter((row) => !pressure || row.mapLimitPa !== null)
      .map((row) => ({
        x: row.altitudeM / u.altitude,
        y: pressure
          ? row.mapLimitPa! / u.pressure
          : flow
            ? (target ? row.targetFlow : row.fullFlow) / u.flow
            : (target ? row.target : row.maximum) / u.power,
      }));
  const propLine = (rows: Sample[]) =>
    rows.map((row) => ({ x: row.speedMs / u.speed, y: selected.get(row) }));
  const available = altitudeLine(upper),
    target = altitudeLine(upper, true),
    reference = altitudeLine(otherUpper);
  const mark = (pressure ? available : target).find(
    (p) => p.x === s.altitudeM / u.altitude,
  );
  const speedLabel =
    units === "aviation" ? "KTAS" : "TAS (" + u.speedName + ")";
  const singleDetails = [
    ["Power available", fmt((r.power ?? 0) / u.power, 1), u.powerName],
    [
      "Scheduled power",
      fmt(sample ? sample.target / u.power : null, 1),
      u.powerName,
    ],
    [
      "Shaft power",
      fmt(sample ? sample.powerW / u.power : null, 1),
      u.powerName,
    ],
    [
      "Thrust power",
      fmt(sample ? sample.usefulW / u.power : null, 1),
      u.powerName,
    ],
    [
      engine.kind === "turboprop" ? "Output shaft RPM" : "Engine RPM",
      fmt(sample?.shaftRPM),
      "rpm",
    ],
    [
      "Shaft torque",
      fmt(sample ? sample.shaftTorqueNm / torque : null, 1),
      torqueUnit,
    ],
    ["Propeller RPM", fmt(sample?.rpm), "rpm"],
    [
      "Propeller torque",
      fmt(sample ? sample.propTorqueNm / torque : null, 1),
      torqueUnit,
    ],
    ["Thrust", fmt(sample ? sample.thrustN / force : null, 1), forceUnit],
    ["Efficiency", fmt(sample ? sample.efficiency * 100 : null, 1), "%"],
    ["Blade pitch at 75%", fmt(sample?.pitchDeg, 1), "°"],
    ["Helical tip Mach", fmt(sample?.tipMach, 3), ""],
    ["Advance ratio J", fmt(sample?.advanceRatio, 3), ""],
    ["Thrust coefficient Cₜ", fmt(sample?.ct, 4), ""],
    ["Power coefficient Cₚ", fmt(sample?.cp, 4), ""],
    [
      "Disk loading",
      fmt(
        sample
          ? sample.diskLoadingPa / (force / (metric ? 1 : U.ft ** 2))
          : null,
        2,
      ),
      metric ? "N/m²" : "lbf/ft²",
    ],
    ["Fuel flow", fmt(sample ? sample.flow / u.flow : null, 2), u.flowName],
    [
      "Effective BSFC",
      fmt(
        sample?.effectiveBsfc != null
          ? sample.effectiveBsfc * (metric ? 3.6e9 : (3600 * U.hp) / U.lb)
          : null,
        metric ? 0 : 3,
      ),
      metric ? "g/kWh" : "lb/(hp·h)",
    ],
    ...(piston(engine)
      ? [
          [
            "Manifold pressure",
            fmt(sample?.mapPa != null ? sample.mapPa / u.pressure : null, 1),
            u.pressureName,
          ],
          [
            "MAP limit",
            fmt(
              sample?.mapLimitPa != null
                ? sample.mapLimitPa / u.pressure
                : null,
              1,
            ),
            u.pressureName,
          ],
        ]
      : [
          [
            "Shaft torque limit",
            fmt(
              engine.maxShaftTorqueNm ? engine.maxShaftTorqueNm / torque : null,
              1,
            ),
            torqueUnit,
          ],
          [
            "Flat rating altitude",
            fmt((engine.flatRatingAltitudeM ?? 0) / u.altitude),
            u.altitudeName,
          ],
        ]),
  ];
  return (
    <section className="propulsion" aria-label="Propulsion">
      <div className="section-heading">
        <div>
          <h2>Propulsion</h2>
          <p className="powerplant-name">
            {count > 1 && count + " × "}
            {engine.name} · {prop.name}
          </p>
        </div>
        <span className="badge">{modes[s.objective]}</span>
      </div>
      {analysis.warnings.map((w) => (
        <div className="notice" key={w}>
          {w}
        </div>
      ))}
      {!op && (
        <div className="notice" role="status">
          No level-flight solution at this setting.{" "}
          {single
            ? "Clear the manual overrides to inspect other speeds."
            : "Inspect the propeller at a specified speed or adjust the scenario."}
        </div>
      )}
      <div className="powerplant-stats" data-testid="propulsion-cruise">
        <Metric
          label="Cruise TAS"
          value={fmt(cruise !== undefined ? cruise / u.speed : null, 1)}
          unit={u.speedName}
          detail={fmt(s.altitudeM / u.altitude) + " " + u.altitudeName + " MSL"}
        />
        <Metric
          label="Shaft Power"
          value={fmt(op ? (count * op.powerW) / u.power : null, 1)}
          unit={u.powerName}
          detail={
            op
              ? fmt((100 * op.powerW) / engine.ratedPowerW, 1) + "% rated"
              : undefined
          }
        />
        <Metric
          label="Thrust"
          value={fmt(op ? (count * op.thrustN) / force : null, 1)}
          unit={forceUnit}
          detail={op ? fmt(op.efficiency * 100, 1) + "% efficient" : undefined}
        />
        <Metric
          label="Propeller RPM"
          value={fmt(op?.rpm)}
          unit="rpm"
          detail={op?.state}
        />
        <Metric
          label="Fuel Flow"
          value={fmt(op ? (count * op.flow) / u.flow : null, 2)}
          unit={u.flowName}
          detail={
            count > 1
              ? "Aircraft total"
              : s.mixture === "rich"
                ? "Full rich"
                : undefined
          }
        />
      </div>
      {!single && (
        <>
          <div className="propulsion-controls">
            <label htmlFor="power-slider">
              Cruise power <strong>{fmt(request, 1)}%</strong>
            </label>
            <input
              id="power-slider"
              className="range"
              type="range"
              min="20"
              max="100"
              step=".5"
              value={sliderValue}
              onChange={(ev) =>
                set({
                  powerFraction: Number(ev.target.value) / 100,
                  objective: powerMode ? "optimized" : "selected",
                })
              }
            />
            <div className="segmented">
              <button
                className={s.objective === "fast" ? "active" : ""}
                onClick={() => set({ objective: "fast" })}
              >
                Max cruise
              </button>
              <button
                disabled={s.propControl === "fixed"}
                title={
                  s.propControl === "fixed"
                    ? "Choose adjustable blades to optimize thrust"
                    : "Find the highest thrust at the requested power"
                }
                className={powerMode ? "active" : ""}
                aria-pressed={powerMode}
                onClick={() =>
                  set({
                    objective: powerMode ? "selected" : "optimized",
                    powerFraction: sliderValue / 100,
                  })
                }
              >
                Best thrust
              </button>
            </div>
            {pins.length > 0 && (
              <select
                aria-label="Compare propulsion with"
                value={pin ? pins.indexOf(pin) : ""}
                onChange={(ev) =>
                  setComparison(
                    ev.target.value === ""
                      ? undefined
                      : pins[Number(ev.target.value)],
                  )
                }
              >
                <option value="">Compare with…</option>
                {pins.map((p, i) => (
                  <option key={i} value={i}>
                    {i + 1} ·{" "}
                    {engines.find((e) => e.id === p.scenario.engineId)?.name} ·{" "}
                    {
                      propellers.find((v) => v.id === p.scenario.propellerId)
                        ?.name
                    }
                  </option>
                ))}
              </select>
            )}
          </div>
          {pin && !ref && (
            <p className="notice">
              This pin has no operating curves. Choose a solved scenario without
              manual overrides.
            </p>
          )}
          {ref && (
            <p className="powerplant-name">
              Pinned · {ref.engine.name} ·{" "}
              {propellers.find((row) => row.id === ref.s.propellerId)?.name} ·{" "}
              {fmt(ref.s.altitudeM / u.altitude)} {u.altitudeName} MSL
            </p>
          )}
          <div className="two-cards propulsion-charts">
            <div className="card">
              <div className="card-heading">
                <h3>Engine vs Altitude</h3>
                <select
                  aria-label="Engine chart"
                  value={pressure ? "pressure" : flow ? "flow" : "power"}
                  onChange={(ev) => setEngineAxis(ev.target.value)}
                >
                  <option value="power">Power</option>
                  <option value="flow">Fuel flow</option>
                  {piston(engine) && (
                    <option value="pressure">MAP limit</option>
                  )}
                </select>
              </div>
              <Chart
                series={[
                  {
                    name: "Available",
                    color: limitColor,
                    points: available,
                    fill: true,
                  },
                  ...(!pressure
                    ? [
                        {
                          name: "Scheduled",
                          color: activeColor,
                          points: target,
                          dashed: true,
                        },
                      ]
                    : []),
                  ...(reference.length
                    ? [
                        {
                          name: "Pinned limit",
                          color: comparisonColor,
                          points: reference,
                          dashed: true,
                        },
                      ]
                    : []),
                ]}
                xLabel={"Altitude MSL (" + u.altitudeName + ")"}
                yLabel={engineLabel}
                marker={
                  mark
                    ? { ...mark, label: fmt(mark.x) + " " + u.altitudeName }
                    : undefined
                }
                onPickX={(x) =>
                  set({
                    altitudeM: clamp(
                      Math.round(x / 100) * 100 * u.altitude,
                      s.atmosphere.fieldElevationM,
                      maximumHeight,
                    ),
                  })
                }
              />
              <p className="chart-hint">
                Select an altitude to update the scenario.
                {count > 1 && " Per engine."}
              </p>
            </div>
            <div className="card">
              <div className="card-heading">
                <h3>Propeller vs TAS</h3>
                <select
                  aria-label="Propeller chart"
                  value={propAxis}
                  onChange={(ev) => setPropAxis(ev.target.value)}
                >
                  {Object.entries(choices).map(([key, item]) => (
                    <option key={key} value={key}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </div>
              <Chart
                series={[
                  {
                    name: "Selected",
                    color: activeColor,
                    points: propLine(curve),
                    fill: true,
                  },
                  ...(ref
                    ? [
                        {
                          name: "Pinned",
                          color: comparisonColor,
                          points: propLine(otherCurve),
                          dashed: true,
                        },
                      ]
                    : []),
                ]}
                xLabel={speedLabel}
                yLabel={
                  selected.title +
                  (selected.unit ? " (" + selected.unit + ")" : "")
                }
                digits={selected.digits}
                marker={
                  sample
                    ? {
                        x: sample.speedMs / u.speed,
                        y: selected.get(sample),
                        label:
                          fmt(sample.speedMs / u.speed, 1) + " " + u.speedName,
                      }
                    : undefined
                }
                onPickX={(x) =>
                  setSpeed(
                    Math.min(maxSpeed, (Math.round(x * 10) * u.speed) / 10),
                  )
                }
              />
              <p className="chart-hint">
                Select a speed to inspect one propeller. Cruise stays unchanged.
              </p>
            </div>
          </div>
        </>
      )}
      {(!single || op) && (
        <div className="card propulsion-inspector">
          <div className="card-heading">
            <h3>Operating Point{count > 1 ? " per Engine" : ""}</h3>
            {!single && (
              <div className="probe-controls">
                <NumberField
                  label="Inspect TAS"
                  unit={u.speedName}
                  min={0}
                  automatic={speed === null}
                  value={(probeSpeed ?? NaN) / u.speed}
                  onChange={(v) => setSpeed(v * u.speed)}
                />
                <div className="segmented">
                  <button
                    className={speed === 0 ? "active" : ""}
                    onClick={() => setSpeed(0)}
                  >
                    Static
                  </button>
                  <button
                    disabled={!op}
                    className={speed === null && op ? "active" : ""}
                    onClick={() => setSpeed(null)}
                  >
                    Cruise
                  </button>
                </div>
              </div>
            )}
          </div>
          {sample ? (
            <>
              <div className="propulsion-caption">
                <span>{sample.state}</span> · {prop.blades} blades ·{" "}
                {fmt(s.propDiameterM / u.diameter, 1)} {u.diameterName} ·{" "}
                {fmt(s.reductionRatio, 2)}∶1 drive
              </div>
              <dl className="propulsion-values">
                {singleDetails.map(([label, value, unit]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      {value} <small>{unit}</small>
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          ) : (
            <p className="notice">
              Enter an inspection speed between 0 and{" "}
              {fmt(maxSpeed / u.speed, 1)} {u.speedName}.
            </p>
          )}
        </div>
      )}
      {!single && <PropellerComparison {...{ solutions, s, set, units }} />}
      <details className="card method-details">
        <summary>
          Model and References <span>+</span>
        </summary>
        <p>
          The cruise totals and scenario inputs are shared with Performance,
          Climb &amp; Trip and Weight &amp; Balance. The curves show one engine
          and one propeller. The installed mass changes only when you apply the
          assembly calculation below.
        </p>
        <p>
          Available power follows the atmosphere and engine rating. Scheduled
          power includes the selected mixture and control limits before
          propeller absorption. Range and endurance hold the solved cruise
          request during sweeps. Fuel curves use the corresponding shaft power.
          Each pin keeps its own atmosphere and controls.
        </p>
        <p>
          Blade geometry uses the catalog's generic blade model. Static
          propulsive efficiency is zero because forward speed is zero. The
          inspection speed changes the inflow independently of aircraft drag.
          Torque assumes a lossless reduction drive.
        </p>
        <SourceLinks
          ids={[...engine.sources, ...prop.sources, "MIT_PROP", "PISTON_LAPSE"]}
        />
      </details>
    </section>
  );
}

// Reuse the dropdown's solved points. Applying a row uses precisely the
// diameter, governor, reduction and blade settings used to calculate it.
function PropellerComparison({
  solutions,
  s,
  set,
  units,
}: Pick<Props, "solutions" | "s" | "set" | "units">) {
  const u = displayUnits(units);
  const [sort, setSort] = useState("speed");
  const ranked = [...solutions].sort(({ point: a }, { point: b }) => {
    if (sort === "flow") return a.fuelM3s - b.fuelM3s;
    if (sort === "tip") return a.propeller.tipMach - b.propeller.tipMach;
    if (sort === "efficiency")
      return b.propeller.efficiency - a.propeller.efficiency;
    return b.speedMs - a.speedMs;
  });
  return (
    <details className="card method-details propeller-table">
      <summary>
        Compare Propellers ({ranked.length})<span>+</span>
      </summary>
      <div className="card-heading">
        <p>
          Each row uses the propeller’s default settings at the current cruise
          objective. Fuel flow is the aircraft total. Check installation
          compatibility separately.
        </p>
        <select
          aria-label="Rank propellers by"
          value={sort}
          onChange={(ev) => setSort(ev.target.value)}
        >
          <option value="speed">Highest cruise TAS</option>
          <option value="efficiency">Highest efficiency</option>
          <option value="flow">Lowest fuel flow</option>
          <option value="tip">Lowest tip Mach</option>
        </select>
      </div>
      {ranked.length === 0 ? (
        <p>No level-flight solutions at this setting.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Propeller</th>
                <th>TAS ({u.speedName})</th>
                <th>Fuel ({u.flowName})</th>
                <th>Efficiency</th>
                <th>RPM</th>
                <th>Tip Mach</th>
                <th>Scenario</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map(({ propeller, settings, point }) => {
                const active = Object.entries(settings).every(
                  ([key, value]) => s[key as keyof Scenario] === value,
                );
                return (
                  <tr key={propeller.id}>
                    <td>
                      {propeller.name}
                      <small>
                        {fmt(propeller.diameterM / u.diameter, 1)}{" "}
                        {u.diameterName} · {propeller.control}
                      </small>
                    </td>
                    <td>
                      {fmt(point.speedMs / u.speed, 1)}
                      {point.aboveVne && <small>Above VNE</small>}
                    </td>
                    <td>{fmt(point.fuelM3s / u.flow, 2)}</td>
                    <td>{fmt(point.propeller.efficiency * 100, 1)}%</td>
                    <td>{fmt(point.propeller.rpm)}</td>
                    <td>{fmt(point.propeller.tipMach, 3)}</td>
                    <td>
                      <button
                        className="button small"
                        disabled={active}
                        aria-label={
                          (active ? "Selected " : "Use ") + propeller.name
                        }
                        onClick={() => set(settings)}
                      >
                        {active ? "Selected" : "Use"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
