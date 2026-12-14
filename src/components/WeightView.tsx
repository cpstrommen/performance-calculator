import { useMemo, useState } from "react";
import type { Aircraft, Scenario, Units } from "../core/types";
import { enginePosition, loading, cgBoundsAtMass } from "../core/loading";
import { U } from "../core/units";
import { Chart } from "./Chart";
import { Metric, NumberField } from "./Fields";
import { displayUnits, fmt, SourceLinks } from "./PerformanceView";

export function WeightView({
  a,
  s,
  set,
  units,
}: {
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
  const [oldMass, setOldMass] = useState(NaN),
    [oldArm, setOldArm] = useState(NaN),
    [newMass, setNewMass] = useState(NaN);
  const [target, setTarget] = useState<number | null>(null),
    [mountOffset, setMountOffset] = useState<number | null>(null);
  const [applied, setApplied] = useState(false),
    [example, setExample] = useState(false);
  const [appliedBaseline, setAppliedBaseline] = useState<{
    emptyMassKg: number;
    emptyCGM: number;
  } | null>(null);
  const base =
    applied && appliedBaseline
      ? appliedBaseline
      : { emptyMassKg: s.emptyMassKg, emptyCGM: s.emptyCGM };
  const swap = useMemo(() => {
    try {
      return {
        value: enginePosition({
          emptyMassKg: base.emptyMassKg,
          emptyCGM: base.emptyCGM,
          removedMassKg: oldMass,
          removedArmM: oldArm,
          newMassKg: newMass,
          targetCGM: target ?? base.emptyCGM,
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
    target,
    mountOffset,
  ]);
  const trace = useMemo(() => {
    try {
      return Array.from({ length: 31 }, (_, i) => {
        const p = loading(a, s, s.fuelM3 * (1 - i / 30));
        return { x: p.cgM / u.arm, y: p.massKg / u.mass, outsideCG: !p.inCG };
      });
    } catch {
      return [];
    }
  }, [a, s, u.arm, u.mass]);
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
  function edit(fn: (n: number) => void, n: number) {
    fn(n);
    setApplied(false);
  }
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
            label="Loaded weight"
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
            detail="Aft of the selected aircraft datum"
          />
        </div>
        <div className="card">
          <Metric
            label="Weight allowance"
            value={fmt(
              current ? (a.maxMassKg - current.massKg) / u.mass : null,
            )}
            unit={u.massName}
          />
        </div>
      </div>
      <div className="card">
        <div className="card-heading">
          <div>
            <h3>Loading envelope & fuel burn</h3>
            <p>
              Trace from current fuel to empty tanks, with the selected
              occupants and gear state.
            </p>
          </div>
          <span className="badge neutral">CG reference</span>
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
          marker={
            current
              ? {
                  x: current.cgM / u.arm,
                  y: current.massKg / u.mass,
                  label: "Current loading",
                }
              : undefined
          }
          xDomain={[(minCG - 2 * U.inch) / u.arm, (maxCG + 2 * U.inch) / u.arm]}
          yDomain={[minMass / u.mass, maxMass / u.mass]}
        />
        <p className="muted">
          {a.datum} The source design envelope is not an empty-CG limit.
          Aircraft-specific empty CG must come from the actual weighing record.
        </p>
      </div>
      <div className="card">
        <div className="card-heading">
          <div>
            <h3>Loading stations</h3>
            <p>
              Reference station arms; adjustable positions retain their listed
              range.
            </p>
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
          Empty weight and CG, fuel quantity and fuel density are editable in
          the scenario panel. Published fuel arms use a constant-arm
          approximation for these tank configurations.
        </p>
      </div>
      <div className="card swap-card">
        <div className="card-heading">
          <div>
            <div className="eyebrow">Engine-swap exploration</div>
            <h3>Position the replacement assembly</h3>
            <p>
              Remove the complete old package, then solve the new package
              position to preserve or target empty CG.
            </p>
          </div>
          <button
            className="button secondary small"
            onClick={() => {
              setOldMass(350 * U.lb);
              setOldArm(25 * U.inch);
              setNewMass(330 * U.lb);
              setExample(true);
              setApplied(false);
            }}
          >
            Use illustrative example
          </button>
        </div>
        {example && (
          <div className="reference-note">
            Illustrative assembly weights and positions are loaded. They are not
            measurements of this airplane.
          </div>
        )}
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
          <NumberField
            label="Target aircraft empty CG"
            value={(target ?? s.emptyCGM) / u.arm}
            onChange={(n) => {
              setTarget(n * u.arm);
              setApplied(false);
            }}
            unit={u.armName}
          />
          <NumberField
            label="New CG from mounting plane (optional)"
            value={mountOffset === null ? NaN : mountOffset / u.arm}
            onChange={(n) => {
              setMountOffset(Number.isFinite(n) ? n * u.arm : null);
              setApplied(false);
            }}
            unit={u.armName}
            hint="Signed offset: forward is negative."
          />
        </div>
        {swap.value ? (
          <>
            <div className="swap-output">
              <Metric
                label="Required new assembly CG"
                value={fmt(swap.value.requiredArmM / u.arm, 2)}
                unit={u.armName}
                detail="Aft of aircraft datum"
              />
              <Metric
                label="Move assembly CG"
                value={fmt(Math.abs(swap.value.movementM) / u.arm, 2)}
                unit={`${u.armName} ${swap.value.movementM < 0 ? "forward" : "aft"}`}
              />
              <Metric
                label="New empty weight"
                value={fmt(swap.value.newEmptyMassKg / u.mass, 1)}
                unit={u.massName}
              />
              {swap.value.mountArmM !== null && (
                <Metric
                  label="New mounting-plane arm"
                  value={fmt(swap.value.mountArmM / u.arm, 2)}
                  unit={u.armName}
                />
              )}
            </div>
            <PositionDiagram
              oldArm={oldArm}
              newArm={swap.value.requiredArmM}
              target={target ?? s.emptyCGM}
              units={units}
            />
            <button
              className="button primary"
              disabled={applied}
              onClick={() => {
                setAppliedBaseline({
                  emptyMassKg: s.emptyMassKg,
                  emptyCGM: s.emptyCGM,
                });
                set({
                  emptyMassKg: swap.value!.newEmptyMassKg,
                  emptyCGM: target ?? s.emptyCGM,
                });
                setApplied(true);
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
        <p className="muted">
          Positive movement is aft. These are assembly CG positions;
          mounting-plane movement also depends on each package’s geometry.
          Matching empty CG does not establish structural suitability or
          all-loading CG compliance.
        </p>
      </div>
      <details className="card method-details">
        <summary>
          Loading references <span>+</span>
        </summary>
        <SourceLinks ids={[...a.sources, "FAA_WEIGHT_BALANCE"]} />
      </details>
    </>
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
