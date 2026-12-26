import { useMemo, useState } from "react";
import type { Aircraft, Engine, Scenario, Units } from "../core/types";
import {
  replacementCG,
  enginePosition,
  loading,
  cgBoundsAtMass,
} from "../core/loading";
import { propellers } from "../core/propeller";
import { assemblyDefaults } from "../core/installation";
import { U } from "../core/units";
import { Chart } from "./Chart";
import { Metric, NumberField } from "./Fields";
import { displayUnits, fmt, SourceLinks } from "./PerformanceView";

export function WeightView({
  landingFuel,
  a,
  s,
  set,
  units,
}: {
  landingFuel?: number;
  a: Aircraft;
  s: Scenario;
  set: (v: Partial<Scenario>) => void;
  units: Units;
}) {
  const u = displayUnits(units);
  const current = useMemo(() => {
    try {
      return loading(a, s);
    } catch {
      return null;
    }
  }, [a, s]);
  const trace = useMemo(() => {
    try {
      const takeoffFuel = s.fuelM3 - s.taxiFuelM3;
      if (!Number.isFinite(takeoffFuel) || takeoffFuel < 0) return [];
      return Array.from(
        { length: landingFuel === undefined ? 1 : 31 },
        (_, i) => {
          const p = loading(
            a,
            s,
            takeoffFuel +
              (((landingFuel ?? takeoffFuel) - takeoffFuel) * i) / 30,
          );
          return { x: p.cgM / u.arm, y: p.massKg / u.mass, outsideCG: !p.inCG };
        },
      );
    } catch {
      return [];
    }
  }, [a, s, u.arm, u.mass, landingFuel]);
  const minMass = Math.max(
      0,
      Math.min(
        Number.isFinite(s.emptyMassKg) ? s.emptyMassKg * 0.85 : 0,
        a.maxMassKg * 0.95,
      ),
    ),
    maxMass = Math.max(a.maxMassKg, current?.massKg || 0) * 1.08;
  const bounds = a.cgEnvelope.filter((v) => v.massKg >= minMass);
  // Include the interpolated boundary at the lower plot edge instead of drawing the envelope from zero weight.
  const lower = (() => {
    try {
      const p = loading(
        a,
        {
          ...s,
          emptyMassKg: minMass,
          emptyCGM: s.emptyCGM,
          stationMasses: Object.fromEntries(a.stations.map((st) => [st.id, 0])),
        },
        0,
      );
      return { massKg: minMass, forwardM: p.forwardM, aftM: p.aftM };
    } catch {
      return a.cgEnvelope[0];
    }
  })();
  const envelope = [lower, ...bounds];
  const maximumBounds = cgBoundsAtMass(a, a.maxMassKg);
  const maxCG = Math.max(
    ...a.cgEnvelope.map((v) => v.aftM),
    ...(current ? [current.cgM] : []),
    ...trace.map((p) => p.x * u.arm),
  );
  const minCG = Math.min(
    ...a.cgEnvelope.map((v) => v.forwardM),
    ...(current ? [current.cgM] : []),
    ...trace.map((p) => p.x * u.arm),
  );
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>Weight and Balance</h2>
        </div>
        <span
          role="status"
          data-testid="loading-status"
          className={
            "badge " +
            (current?.inCG &&
            current.withinWeight &&
            !trace.some((p) => p.outsideCG) &&
            !current.stationIssues.length
              ? "success"
              : "attention")
          }
        >
          {!current
            ? "Complete loading inputs"
            : !current.inCG
              ? current.withinWeight
                ? "Outside CG limits"
                : "Outside CG and weight limits"
              : !current.withinWeight
                ? "Above maximum weight"
                : trace.some((p) => p.outsideCG)
                  ? "Fuel-burn CG leaves limits"
                  : current.stationIssues.length
                    ? "Review loading"
                    : "Within reference envelope"}
        </span>
      </div>
      {current && current.stationIssues.length > 0 && (
        <div className="notice error" role="alert">
          {current.stationIssues.join(" ")}
        </div>
      )}
      <div className="three-cards">
        <div className="card">
          <Metric
            label="Loaded Weight"
            value={fmt(current ? current.massKg / u.mass : null)}
            unit={u.massName}
            detail={`Maximum ${fmt(a.maxMassKg / u.mass)} ${u.massName}`}
          />
        </div>
        <div className="card">
          <Metric
            label="Loaded CG"
            value={fmt(current ? current.cgM / u.arm : null, 2)}
            unit={u.armName}
            detail="Aft of datum"
          />
        </div>
        <div className="card">
          <Metric
            label="Weight Allowance"
            value={fmt(
              current ? (a.maxMassKg - current.massKg) / u.mass : null,
            )}
            unit={u.massName}
          />
        </div>
      </div>
      <div className="card">
        <div className="card-heading">
          <h3>Loading Envelope</h3>
        </div>
        <Chart
          series={[
            {
              name: "Forward CG limit",
              color: "var(--chart-reference)",
              points: envelope.map((v) => ({
                x: v.forwardM / u.arm,
                y: v.massKg / u.mass,
              })),
            },
            {
              name: "Aft CG limit",
              color: "var(--chart-reference)",
              points: envelope.map((v) => ({
                x: v.aftM / u.arm,
                y: v.massKg / u.mass,
              })),
            },
            {
              name: "Maximum takeoff weight",
              color: "var(--chart-reference)",
              points: [
                {
                  x: maximumBounds.forwardM / u.arm,
                  y: a.maxMassKg / u.mass,
                },
                { x: maximumBounds.aftM / u.arm, y: a.maxMassKg / u.mass },
              ],
            },
            {
              name: "Fuel-burn trace",
              color: "var(--accent)",
              points: trace,
            },
          ]}
          xLabel={`CG aft of datum (${u.armName})`}
          yLabel={`Weight (${u.massName})`}
          showLegend={false}
          dots={
            trace.length
              ? [
                  { ...trace[0], label: "Takeoff", color: "#24b56b" },
                  ...(landingFuel === undefined
                    ? []
                    : [
                        {
                          ...trace.at(-1)!,
                          label: "Landing",
                          color: "#ed5050",
                        },
                      ]),
                ]
              : []
          }
          xDomain={[(minCG - 2 * U.inch) / u.arm, (maxCG + 2 * U.inch) / u.arm]}
          yDomain={[minMass / u.mass, maxMass / u.mass]}
        />
        <p className="muted">
          Reference POH and W&amp;B for actual aircraft CG, chart for reference
          only.
        </p>
      </div>
      <div className="card">
        <div className="card-heading">
          <div>
            <h3>Loading Stations</h3>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Station</th>
                <th>Weight ({u.massName})</th>
                <th>Arm ({u.armName})</th>
                <th>Moment ({u.momentName})</th>
              </tr>
            </thead>
            <tbody>
              {a.stations.map((st) => {
                const m = s.stationMasses[st.id] ?? 0,
                  arm = s.stationArms[st.id] ?? st.armM;
                return (
                  <tr key={st.id}>
                    <td>
                      {st.name}
                      {st.maxKg && (
                        <small>
                          Max {fmt(st.maxKg / u.mass)} {u.massName}
                        </small>
                      )}
                    </td>
                    <td>
                      <NumberField
                        label={`${st.name} weight`}
                        min={0}
                        value={m / u.mass}
                        onChange={(n) =>
                          set({
                            stationMasses: {
                              ...s.stationMasses,
                              [st.id]: n * u.mass,
                            },
                          })
                        }
                      />
                    </td>
                    <td>
                      {st.minArmM !== undefined ? (
                        <NumberField
                          label={`${st.name} arm`}
                          value={arm / u.arm}
                          onChange={(n) =>
                            set({
                              stationArms: {
                                ...s.stationArms,
                                [st.id]: n * u.arm,
                              },
                            })
                          }
                          min={st.minArmM / u.arm}
                          max={st.maxArmM! / u.arm}
                        />
                      ) : (
                        fmt(arm / u.arm, 2)
                      )}
                    </td>
                    <td>{fmt((m * arm) / u.moment, 1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted">
          Reference POH and W&amp;B for actual loading station arms
        </p>
      </div>
      <details className="card method-details">
        <summary>
          Loading References <span>+</span>
        </summary>
        <SourceLinks ids={[...a.sources, "FAA_WEIGHT_BALANCE"]} />
      </details>
    </>
  );
}

export function EngineSwap({
  visible,
  a,
  stock,
  engine,
  s,
  set,
  units,
}: {
  visible: boolean;
  a: Aircraft;
  stock: Engine;
  engine: Engine;
  s: Scenario;
  set: (v: Partial<Scenario>) => void;
  units: Units;
}) {
  const u = displayUnits(units);
  const saved = s.appliedSwap;
  const defaults = assemblyDefaults(a, stock, engine, s);
  const base = {
    emptyMassKg: saved?.originalMassKg ?? s.emptyMassKg,
    emptyCGM: saved?.originalCGM ?? s.emptyCGM,
  };
  const sameInstallation =
    saved !== null &&
    saved.engineId === engine.id &&
    saved.propellerId === s.propellerId &&
    saved.propDiameterM === s.propDiameterM;
  const [removedMass, setRemovedMass] = useState(saved?.removedMassKg ?? null);
  const [removedArm, setRemovedArm] = useState(saved?.removedArmM ?? null);
  // The removed assembly is tied to the airframe. Manual replacement
  // measurements belong only to the selected engine, propeller and diameter.
  const installation = [engine.id, s.propellerId, s.propDiameterM].join(":");
  const [replacement, setReplacement] = useState({
    installation,
    mass: sameInstallation ? saved.newMassKg : null,
    arm: sameInstallation ? saved.newArmM : null,
    target: sameInstallation && saved.newArmM === null ? s.emptyCGM : null,
  });
  if (installation !== replacement.installation)
    setReplacement({ installation, mass: null, arm: null, target: null });
  const oldMass = removedMass ?? defaults.removedMassKg;
  const oldArm = removedArm ?? defaults.removedArmM;
  const newMass = replacement.mass ?? defaults.newMassKg;
  const solveArm = replacement.target !== null;
  const enteredArm = replacement.arm ?? oldArm;
  const assembly = {
    ...base,
    removedMassKg: oldMass,
    removedArmM: oldArm,
    newMassKg: newMass,
  };
  // The inverse solution also gives the one-click match to the original CG.
  const target = replacement.target ?? base.emptyCGM;
  const swap = useMemo(() => {
    try {
      const result = enginePosition({
        ...assembly,
        targetCGM: target,
        newCGFromMountM: null,
      });
      const newArm = solveArm ? result.requiredArmM : enteredArm;
      const newCG = solveArm ? target : replacementCG(assembly, newArm);
      if (!Number.isFinite(newCG))
        throw new Error("Enter the new assembly mounting arm.");
      return { value: { ...result, newArm, newCG }, error: null };
    } catch (e) {
      return { value: null, error: (e as Error).message };
    }
  }, [
    base.emptyMassKg,
    base.emptyCGM,
    oldMass,
    oldArm,
    newMass,
    target,
    solveArm,
    enteredArm,
  ]);
  const savedArm = solveArm ? null : enteredArm;
  const applied =
    sameInstallation &&
    saved.removedMassKg === removedMass &&
    saved.removedArmM === removedArm &&
    saved.newMassKg === replacement.mass &&
    saved.newArmM === savedArm &&
    swap.value?.newCG === s.emptyCGM;
  if (!visible) return null;
  return (
    <div className="card swap-card">
      <div className="card-heading">
        <h3>Engine Swap Moment Change</h3>
        <select
          aria-label="Solve installation for"
          value={solveArm ? "arm" : "cg"}
          onChange={(e) =>
            setReplacement({
              ...replacement,
              arm:
                e.target.value === "cg" ? (swap.value?.newArm ?? null) : null,
              target: e.target.value === "arm" ? base.emptyCGM : null,
            })
          }
        >
          <option value="cg">Solve for empty CG</option>
          <option value="arm">Solve for assembly arm</option>
        </select>
      </div>
      <div className="assembly-pair">
        <div>
          Original · {stock.name}
          {stock.kind !== "jet" && (
            <small>
              {propellers.find((p) => p.id === a.defaultPropellerId)?.name}
            </small>
          )}
        </div>
        <div>
          Replacement · {engine.name}
          {engine.kind !== "jet" && (
            <small>
              {propellers.find((p) => p.id === s.propellerId)?.name}
            </small>
          )}
        </div>
      </div>
      <p className="installation-reference">
        Auto uses modeled weights and arms. Use measured values for the actual
        installation.
        {a.engineCount === 2 && " Weights include both assemblies."}
      </p>
      <div className="form-grid four assembly-inputs">
        <NumberField
          label="Removed assembly weight"
          automatic={removedMass === null}
          onAuto={() => setRemovedMass(null)}
          value={oldMass / u.mass}
          onChange={(n) => setRemovedMass(n * u.mass)}
          unit={u.massName}
        />
        <NumberField
          label="Removed assembly CG arm"
          automatic={removedArm === null}
          onAuto={() => setRemovedArm(null)}
          value={oldArm / u.arm}
          onChange={(n) => setRemovedArm(n * u.arm)}
          unit={u.armName}
        />
        <NumberField
          label="New assembly weight"
          automatic={replacement.mass === null}
          onAuto={() => setReplacement({ ...replacement, mass: null })}
          value={newMass / u.mass}
          onChange={(n) => setReplacement({ ...replacement, mass: n * u.mass })}
          unit={u.massName}
        />
        {solveArm ? (
          <NumberField
            label="Target aircraft empty CG"
            value={target / u.arm}
            step={0.01}
            onChange={(n) =>
              setReplacement({ ...replacement, target: n * u.arm })
            }
            unit={u.armName}
          />
        ) : (
          <NumberField
            label="New assembly mounting arm"
            automatic={replacement.arm === null}
            onAuto={() => setReplacement({ ...replacement, arm: null })}
            value={enteredArm / u.arm}
            step={0.1}
            onChange={(n) => setReplacement({ ...replacement, arm: n * u.arm })}
            unit={u.armName}
          />
        )}
      </div>
      <div className="assembly-datum">
        <span>
          Measure each arm from the aircraft datum to the assembly CG. Positive
          is aft.
        </span>
        {!solveArm && swap.value && (
          <button
            className="text-button"
            type="button"
            onClick={() =>
              setReplacement({ ...replacement, arm: swap.value!.requiredArmM })
            }
          >
            Match original CG
          </button>
        )}
      </div>
      {saved && !sameInstallation && (
        <p className="notice">
          The current empty weight and CG include the previous installation.
          Check the assembly inputs before applying this replacement.
        </p>
      )}
      {saved && (
        <button
          className="text-button"
          onClick={() => {
            set({ ...base, appliedSwap: null });
            setReplacement({
              ...replacement,
              target: solveArm ? base.emptyCGM : null,
            });
          }}
        >
          Restore original empty weight &amp; CG
        </button>
      )}
      {swap.value ? (
        <>
          <div className="swap-output">
            <Metric
              label="New Empty Weight"
              value={fmt(swap.value.newEmptyMassKg / u.mass, 1)}
              unit={u.massName}
              detail={`Original ${fmt(base.emptyMassKg / u.mass, 1)} ${u.massName}`}
            />
            <Metric
              label="New Aircraft Empty CG"
              value={fmt(swap.value.newCG / u.arm, 2)}
              unit={u.armName}
              detail={`Original ${fmt(base.emptyCGM / u.arm, 2)} ${u.armName}`}
            />
            <PositionChange
              label="Aircraft CG Shift"
              distance={swap.value.newCG - base.emptyCGM}
              units={units}
            />
            <PositionChange
              label="Mounting Arm Change"
              distance={swap.value.newArm - oldArm}
              units={units}
            />
          </div>
          <PositionDiagram
            oldArm={oldArm}
            newArm={swap.value.newArm}
            oldCG={base.emptyCGM}
            newCG={swap.value.newCG}
            units={units}
          />
          <button
            className="button primary"
            disabled={applied}
            onClick={() => {
              set({
                appliedSwap: {
                  engineId: engine.id,
                  propellerId: s.propellerId,
                  propDiameterM: s.propDiameterM,
                  originalMassKg: base.emptyMassKg,
                  originalCGM: base.emptyCGM,
                  removedMassKg: removedMass,
                  removedArmM: removedArm,
                  newMassKg: replacement.mass,
                  newArmM: savedArm,
                  mountOffsetM: null,
                },
                emptyMassKg: swap.value!.newEmptyMassKg,
                emptyCGM: swap.value!.newCG,
              });
            }}
          >
            {applied ? "Applied to scenario" : "Apply new empty weight & CG"}
          </button>
        </>
      ) : (
        <div className="empty-state compact">
          <span>↔</span>
          <p>{swap.error}</p>
          <small>
            Include engine, mount, propeller, spinner, accessories, exhaust,
            cooling components and fluids in the assembly definition.
          </small>
        </div>
      )}
    </div>
  );
}

function PositionChange({
  label,
  distance,
  units,
}: {
  label: string;
  distance: number;
  units: Units;
}) {
  const u = displayUnits(units);
  const delta = distance / u.arm;
  const zero = Math.abs(delta) < 0.005;
  return (
    <Metric
      label={label}
      value={zero ? fmt(0, 2) : (delta > 0 ? "+" : "") + fmt(delta, 2)}
      unit={u.armName}
      detail={zero ? "No change" : delta < 0 ? "Forward" : "Aft"}
    />
  );
}

function PositionDiagram({
  oldArm,
  newArm,
  oldCG,
  newCG,
  units,
}: {
  oldArm: number;
  newArm: number;
  oldCG: number;
  newCG: number;
  units: Units;
}) {
  const u = displayUnits(units);
  const position = (n: number) => fmt(n / u.arm, 2) + " " + u.armName;
  // Anchor the original CG at the wing. Use one linear scale for the datum,
  // both assembly stations and both CGs, zooming out for large movements.
  const positions = [oldArm, newArm, oldCG, newCG, 0];
  const scale = Math.min(
    175 / Math.max(0.5, Math.abs(oldCG - oldArm)),
    280 / (oldCG - Math.min(...positions)),
    440 / (Math.max(...positions) - oldCG),
  );
  const x = (arm: number) => 320 + (arm - oldCG) * scale;
  const markers = (original: boolean) => {
    const arm = x(original ? oldArm : newArm);
    const cg = x(original ? oldCG : newCG);
    const y = original ? 94 : 154;
    const edge = original ? 0 : 244;
    const elbow = original ? 30 : 214;
    return (
      <g color={original ? "var(--accent)" : "var(--chart-marker)"}>
        <path
          d={`M200 ${edge} L${arm} ${elbow} V${y} M600 ${edge} L${cg} ${elbow} V${y}`}
          stroke="currentColor"
          strokeWidth="2"
          fill="none"
        />
        <circle
          cx={arm}
          cy={y}
          r="7"
          fill="currentColor"
          stroke="var(--panel)"
          strokeWidth="2"
        />
        <g
          transform={`translate(${cg} ${y})`}
          data-testid={original ? "original-cg-marker" : "new-cg-marker"}
        >
          <circle
            r="11"
            fill="var(--panel)"
            stroke="currentColor"
            strokeWidth="2.5"
          />
          <path
            d="M0 0 V-10 A10 10 0 0 1 10 0 Z M0 0 V10 A10 10 0 0 1 -10 0 Z"
            fill="currentColor"
          />
        </g>
      </g>
    );
  };
  return (
    <figure className="position-diagram">
      <div className="position-labels">
        <span>
          Original arm <strong>{position(oldArm)}</strong>
        </span>
        <span>
          Original empty CG <strong>{position(oldCG)}</strong>
        </span>
      </div>
      <svg
        viewBox="0 0 800 244"
        role="img"
        aria-label={`Aircraft empty CG from ${position(oldCG)} to ${position(newCG)}. Assembly arm from ${position(oldArm)} to ${position(newArm)}.`}
      >
        <g
          stroke="var(--diagram-line)"
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeWidth="1.7"
          fill="var(--diagram-fill)"
        >
          {/* Tricycle gear, wheel fairings and propeller */}
          <path d="M151 159l-11 37m188-36 31 37m-17-34 29 31" strokeWidth="5" />
          {[138, 360].map((cx, i) => (
            <g key={cx} transform={`translate(${cx} 199)`}>
              <circle r={i ? 14 : 11} fill="var(--panel)" />
              <circle r="4" />
              <path d="M-19 1 Q-16-23 27-5 L37-2 Q30 2 -19 1Z" />
            </g>
          ))}
          <path d="M81 121 Q67 46 81 32 Q88 30 87 106 L88 134 Q100 198 86 210 Q79 212 81 121Z" />
          {/* Cowling, canopy, rear fuselage and vertical stabilizer */}
          <path d="M90 108 Q103 93 202 92 L246 59 Q259 48 286 48 H333 Q360 49 398 67 Q442 87 600 100 Q633 103 643 85 L682 26 L713 22 L704 121 Q636 143 432 164 Q339 181 230 173 L118 159 Q91 153 90 136Z" />
          <path d="M89 106 Q62 108 48 123 Q61 139 89 139Z" />
          <path
            d="M205 94 L249 61 Q261 54 282 54 L274 94Z M290 54 H332 L353 93 H282Z M342 55 Q374 62 410 82 L427 92 H362Z"
            fill="var(--input-background)"
          />
          <path
            d="M101 129 Q255 148 669 111 Q287 164 126 141Z"
            fill="var(--diagram-line)"
            stroke="none"
            opacity=".7"
          />
          <path
            d="M123 105 H178 M127 111 H169 M197 96 L203 167 M275 100 L276 150 M355 99 L359 149 M326 105 H340 M694 28 L684 99"
            fill="none"
            opacity=".6"
          />
          {/* Near wing and horizontal stabilizer */}
          <path d="M243 156 Q219 153 239 144 Q274 130 330 140 L457 155 L333 163 Q263 164 243 156Z" />
          <path d="M329 144 L339 158 M379 148 L388 157" opacity=".6" />
          <path d="M600 112 Q612 102 644 101 L755 109 Q730 118 613 116Z" />
        </g>
        <path
          d={`M${x(0)} 12 V226`}
          stroke="var(--diagram-datum)"
          strokeWidth="2"
          strokeDasharray="5 4"
        />
        {markers(true)}
        {markers(false)}
        <text x={x(0)} y="237" textAnchor="middle">
          Datum
        </text>
      </svg>
      <div className="position-labels replacement-labels">
        <span>
          New mounting arm <strong>{position(newArm)}</strong>
        </span>
        <span>
          New empty CG <strong>{position(newCG)}</strong>
        </span>
      </div>
    </figure>
  );
}
