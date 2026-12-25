import { useMemo, useState } from "react";
import type { Aircraft, Engine, Scenario, Units } from "../core/types";
import {
  replacementCG,
  enginePosition,
  loading,
  cgBoundsAtMass,
} from "../core/loading";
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
      Math.min(s.emptyMassKg * 0.85, a.maxMassKg * 0.95),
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
  if (!current)
    return (
      <div className="notice error" role="alert">
        Complete the loading inputs in the scenario panel before plotting weight
        and balance.
      </div>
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
          {!current.inCG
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
      {current.stationIssues.length > 0 && (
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
                { x: maximumBounds.forwardM / u.arm, y: a.maxMassKg / u.mass },
                { x: maximumBounds.aftM / u.arm, y: a.maxMassKg / u.mass },
              ],
            },
            { name: "Fuel-burn trace", color: "var(--accent)", points: trace },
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
                const m = s.stationMasses[st.id] || 0,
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
  const [oldMass, setOldMass] = useState(NaN),
    [oldArm, setOldArm] = useState(NaN),
    [newMass, setNewMass] = useState(NaN);
  const [target, setTarget] = useState<number | null>(null),
    [mountOffset, setMountOffset] = useState<number | null>(null);
  const installation = engine.id + ":" + s.propellerId;
  const [appliedTo, setAppliedTo] = useState<string | null>(null);
  const applied = installation === appliedTo;
  const [appliedBaseline, setAppliedBaseline] = useState<{
    emptyMassKg: number;
    emptyCGM: number;
  } | null>(null);
  const base = appliedBaseline
    ? appliedBaseline
    : { emptyMassKg: s.emptyMassKg, emptyCGM: s.emptyCGM };
  const [knownArm, setKnownArm] = useState(false);
  const [newArm, setNewArm] = useState(NaN);
  const assembly = {
    ...base,
    removedMassKg: oldMass,
    removedArmM: oldArm,
    newMassKg: newMass,
  };
  const targetCGM = knownArm
    ? replacementCG(assembly, newArm)
    : (target ?? base.emptyCGM);
  const swap = useMemo(() => {
    try {
      return {
        value: enginePosition({
          emptyMassKg: base.emptyMassKg,
          emptyCGM: base.emptyCGM,
          removedMassKg: oldMass,
          removedArmM: oldArm,
          newMassKg: newMass,
          targetCGM,
          newCGFromMountM: mountOffset,
        }),
        error: null,
      };
    } catch (e) {
      return { value: null, error: (e as Error).message };
    }
  }, [
    base.emptyMassKg,
    base.emptyCGM,
    oldMass,
    oldArm,
    newMass,
    targetCGM,
    mountOffset,
  ]);
  function edit(fn: (n: number) => void, n: number) {
    fn(n);
    setAppliedTo(null);
  }
  if (!visible) return null;
  return (
    <div className="card swap-card">
      <div className="card-heading">
        <h3>Engine Swap Moment Change</h3>
        <select
          aria-label="Solve installation for"
          value={knownArm ? "cg" : "arm"}
          onChange={(e) => {
            setKnownArm(e.target.value === "cg");
            setAppliedTo(null);
          }}
        >
          <option value="arm">Solve for assembly arm</option>
          <option value="cg">Solve for empty CG</option>
        </select>
      </div>
      <p className="installation-reference">
        {engine.name}
        {engine.dryMassKg
          ? " · " +
            fmt(engine.dryMassKg / u.mass, 1) +
            " " +
            u.massName +
            " dry per engine"
          : ""}
        {engine.id !== stock.id && stock.dryMassKg
          ? " · Stock engine " +
            fmt(stock.dryMassKg / u.mass, 1) +
            " " +
            u.massName +
            " dry"
          : ""}
        {(a.engineCount ?? 1) > 1
          ? " · Enter combined assembly weights for both engines."
          : ""}
      </p>
      <div className="form-grid three">
        <NumberField
          label="Removed assembly weight"
          value={oldMass / u.mass}
          onChange={(n) => edit(setOldMass, n * u.mass)}
          unit={u.massName}
        />
        <NumberField
          label="Removed assembly CG arm"
          value={oldArm / u.arm}
          onChange={(n) => edit(setOldArm, n * u.arm)}
          unit={u.armName}
        />
        <NumberField
          label="New assembly weight"
          value={newMass / u.mass}
          onChange={(n) => edit(setNewMass, n * u.mass)}
          unit={u.massName}
        />
        {knownArm ? (
          <NumberField
            label="New assembly CG arm"
            value={newArm / u.arm}
            onChange={(n) => edit(setNewArm, n * u.arm)}
            unit={u.armName}
          />
        ) : (
          <NumberField
            label="Target aircraft empty CG"
            value={targetCGM / u.arm}
            onChange={(n) => {
              setTarget(n * u.arm);
              setAppliedTo(null);
            }}
            unit={u.armName}
          />
        )}
        <NumberField
          label="New CG from mounting plane (optional)"
          value={mountOffset === null ? NaN : mountOffset / u.arm}
          onChange={(n) => {
            setMountOffset(Number.isFinite(n) ? n * u.arm : null);
            setAppliedTo(null);
          }}
          unit={u.armName}
          hint="Signed offset: forward is negative."
        />
      </div>
      {appliedTo && !applied && (
        <p className="notice">
          The current empty weight and CG include the previous installation.
          Check the assembly inputs before applying this replacement.
        </p>
      )}
      {appliedBaseline && (
        <button
          className="text-button"
          onClick={() => {
            set(appliedBaseline);
            setAppliedTo(null);
            setAppliedBaseline(null);
          }}
        >
          Restore original empty weight &amp; CG
        </button>
      )}
      {swap.value ? (
        <>
          <div className="swap-output">
            <Metric
              label={knownArm ? "New Empty CG" : "Required New Assembly CG"}
              value={fmt(
                (knownArm ? targetCGM : swap.value.requiredArmM) / u.arm,
                2,
              )}
              unit={u.armName}
              detail="Aft of datum"
            />
            <Metric
              label="Move Assembly CG"
              value={fmt(Math.abs(swap.value.movementM) / u.arm, 2)}
              unit={`${u.armName} ${swap.value.movementM < 0 ? "forward" : "aft"}`}
            />
            <Metric
              label="New Empty Weight"
              value={fmt(swap.value.newEmptyMassKg / u.mass, 1)}
              unit={u.massName}
            />
            {swap.value.mountArmM !== null && (
              <Metric
                label="New Mounting-Plane Arm"
                value={fmt(swap.value.mountArmM / u.arm, 2)}
                unit={u.armName}
              />
            )}
          </div>
          <PositionDiagram
            oldArm={oldArm}
            newArm={swap.value.requiredArmM}
            target={targetCGM}
            units={units}
          />
          <button
            className="button primary"
            disabled={applied}
            onClick={() => {
              setAppliedBaseline(base);
              set({
                emptyMassKg: swap.value!.newEmptyMassKg,
                emptyCGM: targetCGM,
              });
              setAppliedTo(installation);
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

function PositionDiagram({
  oldArm,
  newArm,
  target,
  units,
}: {
  oldArm: number;
  newArm: number;
  target: number;
  units: Units;
}) {
  const u = displayUnits(units),
    min = Math.min(oldArm, newArm, 0) - 0.3,
    max = Math.max(target, oldArm, newArm) + 0.3;
  const x = (n: number) => 40 + ((n - min) / (max - min)) * 660;
  return (
    <div className="position-diagram">
      <svg
        viewBox="0 0 760 190"
        role="img"
        aria-label="Original and replacement assembly CG positions relative to the aircraft datum"
      >
        <path d="M30 135H720" stroke="var(--diagram-base)" />
        <path
          d="m35 135 90-48h260l100 30h130l60-55h14l-12 73"
          fill="var(--diagram-fill)"
          stroke="var(--diagram-line)"
        />
        <line
          x1={x(0)}
          x2={x(0)}
          y1="24"
          y2="151"
          stroke="var(--diagram-datum)"
          strokeDasharray="4 4"
        />
        <text x={x(0)} y="172" textAnchor="middle">
          Datum
        </text>
        <line
          x1={x(target)}
          x2={x(target)}
          y1="24"
          y2="150"
          stroke="var(--accent)"
        />
        <text x={x(target)} y="18" textAnchor="middle">
          Target empty CG
        </text>
        <circle
          cx={x(oldArm)}
          cy="104"
          r="10"
          fill="var(--text)"
          stroke="var(--diagram-original)"
          strokeWidth="3"
        />
        <circle
          cx={x(newArm)}
          cy="76"
          r="10"
          fill="var(--chart-marker)"
          stroke="var(--text)"
          strokeWidth="3"
        />
        <text x={x(oldArm) + 16} y="109">
          Original · {fmt(oldArm / u.arm, 1)} {u.armName}
        </text>
        <text x={x(newArm) + 16} y="78" className="chart-marker-label">
          New · {fmt(newArm / u.arm, 1)} {u.armName}
        </text>
        <text x="25" y="183">
          ← Nose
        </text>
        <text x="655" y="183">
          Tail →
        </text>
      </svg>
      <small>
        Markers share a linear datum scale. The original illustration is a
        generic outline, not a dimensioned airframe drawing.
      </small>
    </div>
  );
}
