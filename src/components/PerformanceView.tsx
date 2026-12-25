import { useMemo, useState } from "react";
import type { Aircraft, Engine, Scenario, Units } from "../core/types";
import {
  analyze,
  manifoldModel,
  piston,
  bestClimb,
  solveCruise,
  stallEAS,
  speedLimit,
  turn,
} from "../core/performance";
import { atmosphereAt } from "../core/atmosphere";
import type { planTrip, ProfilePoint } from "../core/mission";
import { climbProfile } from "../core/climbProfile";
import { U } from "../core/units";
import { benchmarks, climbBenchmarks, defaultScenario, sources } from "../data";
import { uiText } from "../uiText";
import { propellers } from "../core/propeller";
import { Chart } from "./Chart";
import { Metric, NumberField } from "./Fields";

import { CRUISE_ALTITUDE_MAX_M, displayUnits } from "../core/displayUnits";
export { displayUnits } from "../core/displayUnits";
export const fmt = (n: number | undefined | null, digits = 0) =>
  n === null || n === undefined || !Number.isFinite(n)
    ? "—"
    : n.toLocaleString(undefined, {
        maximumFractionDigits: digits,
        minimumFractionDigits: digits,
      });
export const time = (seconds: number) => {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

export function SourceLinks({ ids }: { ids: string[] }) {
  return (
    <div className="source-links">
      {[...new Set(ids)].map(
        (id) =>
          sources[id] && (
            <a key={id} href={sources[id].url} target="_blank" rel="noreferrer">
              {uiText(sources[id].title)}
              <span>↗</span>
            </a>
          ),
      )}
    </div>
  );
}
export function PerformanceView({
  onView,
  a,
  stock,
  engine,
  s,
  set,
  units,
}: {
  onView: (target: "envelope" | "icing") => void;
  a: Aircraft;
  stock: Engine;
  engine: Engine;
  s: Scenario;
  set: (v: Partial<Scenario>) => void;
  units: Units;
}) {
  const u = displayUnits(units),
    analysis = useMemo(
      () => analyze(a, stock, engine, s),
      [a, stock, engine, s],
    );
  const [chartMode, setChartMode] = useState<"power" | "altitude">("power");
  const r = analysis.result,
    p = r?.point;
  const map =
    r && p && r.power && piston(engine) && s.manualPowerW === null
      ? manifoldModel(engine, r.at, s)
      : null;
  const curves = useMemo(() => {
    if (!r || r.power === null) return [];
    if (chartMode === "power") {
      const data: { x: number; y: number }[] = [];
      if (s.manualPowerW === null)
        for (let percent = 20; percent <= 100; percent += 2) {
          const point = solveCruise(a, engine, r.model, r.load.massKg, r.at, {
            ...s,
            objective: s.objective === "optimized" ? "optimized" : "selected",
            propControl:
              s.objective === "controls" ? "constant-speed" : s.propControl,
            powerFraction: percent / 100,
          });
          if (point) data.push({ x: percent, y: point.speedMs / u.speed });
        }
      const limit = speedLimit(a, r.at);
      return [
        {
          name: "TAS at requested power",
          color: "var(--accent)",
          points: data,
        },
        ...(Number.isFinite(limit)
          ? [
              {
                name: "VNE reference",
                color: "var(--chart-limit)",
                dashed: true,
                points: [
                  { x: 20, y: limit / u.speed },
                  { x: 100, y: limit / u.speed },
                ],
              },
            ]
          : []),
      ];
    }
    const data: { x: number; y: number }[] = [];
    if (s.manualPowerW !== null) return [];
    const start = s.atmosphere.fieldElevationM;
    const top = Math.max(CRUISE_ALTITUDE_MAX_M, s.altitudeM);
    const step = 1000 * U.ft;
    const intervals = Math.ceil((top - start) / step);
    for (let i = 0; i <= intervals; i++) {
      const h = Math.min(start + i * step, top);
      try {
        const at = atmosphereAt(s.atmosphere, h),
          point = solveCruise(a, engine, r.model, r.load.massKg, at, s);
        if (point) data.push({ x: h / u.altitude, y: point.speedMs / u.speed });
      } catch {
        break;
      }
    }
    return [
      {
        name: "TAS at selected controls",
        color: "var(--accent)",
        points: data,
      },
    ];
  }, [r, a, engine, s, chartMode, u.speed, u.altitude]);
  const climb =
    r && p
      ? bestClimb(a, engine, r.model, r.load.massKg, r.at, s, stock)
      : null;
  const turning = p ? turn(p.speedMs, s.bankDeg) : null;
  const bankStall =
    r && turning
      ? stallEAS(r.load.massKg, a, r.model, turning.loadFactor)
      : null;

  return (
    <>
      <div className="section-heading">
        <h2>Cruise Performance</h2>
        <div className="view-actions">
          <button
            className="button small"
            disabled={!p}
            onClick={() => onView("envelope")}
          >
            View in Envelope
          </button>
          <button
            className="button small"
            disabled={!p}
            onClick={() => onView("icing")}
          >
            View in Icing
          </button>
        </div>
      </div>
      {analysis.errors.length > 0 && (
        <div className="notice error" role="alert">
          {analysis.errors.join(" ")}
        </div>
      )}
      <div className="performance-hero">
        <div className="hero-speed">
          <div className="eyebrow">True Airspeed</div>
          <div className="big-number" data-testid="true-airspeed">
            {fmt(p?.speedMs ? p.speedMs / u.speed : null)}
            <span>{u.speedName === "kt" ? "KTAS" : u.speedName}</span>
            <span className="mach-number" data-testid="true-mach">
              Mach {fmt(p && r ? p.speedMs / r.at.soundSpeed : null, 3)}
            </span>
          </div>
          <div className="hero-sub">
            {fmt(s.altitudeM / u.altitude)} {u.altitudeName} MSL <span>·</span>{" "}
            {p ? fmt(p.requestedFraction * 100, 1) : "—"}% requested ·{" "}
            {p ? fmt(p.fraction * 100, 1) : "—"}% delivered
            {(a.engineCount ?? 1) > 1 && " · 2 engines · total power and fuel"}
          </div>
        </div>
        <div className="hero-stats">
          <Metric
            label="Fuel Flow"
            value={fmt(p ? p.fuelM3s / u.flow : null, 1)}
            unit={u.flowName}
          />
          <Metric
            label="Still-Air Range"
            value={fmt(p ? p.stillAirRangeM / u.distance : null)}
            unit={u.distanceName}
            detail={`After ${fmt(s.reserveSeconds / 60)} min reserve`}
          />
          <Metric
            label="Shaft Power"
            value={fmt(p ? p.powerW / u.power : null)}
            unit={u.powerName}
          />
        </div>
      </div>
      {!p && !analysis.errors.length && (
        <div className="notice" role="status">
          {engine.kind === "jet"
            ? "This selection is available in the research catalog. A turbojet thrust solver is not implemented."
            : r?.power === null
              ? "No power model is available for this engine."
              : "Available thrust cannot sustain level flight at these controls. Choose a listed propeller, increase power, reduce loading or lower altitude."}
        </div>
      )}
      {p && (
        <div className="propeller-results" data-testid="propeller-results">
          {(a.engineCount ?? 1) > 1 && (
            <small className="propeller-scope">Each propeller</small>
          )}
          {map && r?.power && (
            <>
              <Metric
                label="Engine RPM"
                value={fmt(p.propeller.rpm * s.reductionRatio)}
                unit="rpm"
              />
              <Metric
                label="Manifold Pressure"
                value={fmt(
                  (map.limit *
                    Math.min(
                      1,
                      p.propeller.powerW /
                        (r.power * map.rpmFactor(p.propeller.rpm)),
                    )) /
                    u.pressure,
                  1,
                )}
                unit={u.pressureName}
              />
            </>
          )}
          <Metric label="Prop RPM" value={fmt(p.propeller.rpm)} unit="rpm" />
          <Metric
            label="Blade Pitch"
            value={fmt(p.propeller.pitchDeg, 1)}
            unit="deg"
          />
          <Metric
            label="Prop Efficiency"
            value={fmt(p.propeller.efficiency * 100, 1)}
            unit="%"
          />
          <Metric
            label="Tip Mach"
            value={fmt(p.propeller.tipMach, 2)}
            unit="M"
          />
          <span className="badge neutral">
            {p.propeller.state}
            {p.aboveVne ? " · Above VNE" : ""}
          </span>
        </div>
      )}
      <div className="card plot-card">
        <div className="card-heading">
          <div>
            <h3>
              {chartMode === "power"
                ? "TAS vs Power Setting"
                : "TAS vs Altitude"}
            </h3>
            <p>
              {chartMode === "power"
                ? "At the selected altitude and loading."
                : "Same requested power, propeller controls and loading."}
            </p>
          </div>
          <div className="segmented">
            <button
              className={chartMode === "power" ? "active" : ""}
              onClick={() => setChartMode("power")}
            >
              Power
            </button>
            <button
              className={chartMode === "altitude" ? "active" : ""}
              onClick={() => setChartMode("altitude")}
            >
              Altitude
            </button>
          </div>
        </div>
        <Chart
          series={curves}
          xLabel={
            chartMode === "power"
              ? "Requested power (% rated)"
              : `Altitude (${u.altitudeName})`
          }
          yLabel={`True airspeed (${u.speedName})`}
          xDomain={chartMode === "power" ? [20, 100] : undefined}
          marker={
            p
              ? {
                  x:
                    chartMode === "power"
                      ? p.requestedFraction * 100
                      : s.altitudeM / u.altitude,
                  y: p.speedMs / u.speed,
                  label: "Selected point",
                }
              : undefined
          }
        />
      </div>
      <div className="three-cards">
        <div className="card small-result">
          <div className="icon-disc">↗</div>
          <h3>Climb Capability</h3>
          <div className="result-number">
            {fmt(climb ? climb.rateMs / u.climb : null)}{" "}
            <small>{u.climbName}</small>
          </div>
          <p>
            Maximum rate at this weight and altitude, using full available
            power.
          </p>
        </div>
        <div className="card small-result">
          <div className="icon-disc">↔</div>
          <h3>Fuel after Reserve</h3>
          <div className="result-number">
            {fmt(p ? p.cruiseFuelM3 / u.volume : null, 1)}{" "}
            <small>{u.volumeName}</small>
          </div>
          <p>
            {fmt(p ? p.reserveFuelM3 / u.volume : null, 1)} {u.volumeName}{" "}
            retained for the selected reserve.
          </p>
        </div>
        <div className="card small-result">
          <div className="icon-disc">◷</div>
          <h3>Cruise Endurance</h3>
          <div className="result-number">
            {p ? time(p.enduranceSeconds) : "—"}
          </div>
          <p>Usable planning fuel with reserves</p>
        </div>
      </div>
      <div className="two-cards">
        <div className="card">
          <div className="card-heading">
            <div>
              <div className="eyebrow">Aerodynamics</div>
              <h3>Glide & Minimum Power</h3>
            </div>
          </div>
          <div className="inline-metrics">
            <Metric
              label="Clean Polar L/D Max"
              value={fmt(r?.glide.ratio, 1)}
              unit=": 1"
            />
            <Metric
              label="Speed at L/D Max"
              value={fmt(r ? r.glide.speedMs / u.speed : null)}
              unit={u.speedName}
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
            value={s.bankDeg}
            onChange={(bankDeg) => set({ bankDeg })}
            unit="deg"
            min={0}
            max={60}
          />
          <div className="inline-metrics">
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
      {analysis.warnings.length > 0 && (
        <div className="notice">
          <strong>Scenario notes</strong>
          <ul>
            {analysis.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      {a.nominalSpeeds && (
        <div className="card reference-speeds">
          <div className="card-heading">
            <h3>Reference Speeds</h3>
          </div>
          <div className="inline-metrics">
            {Object.entries(a.nominalSpeeds).map(([id, v]) => (
              <Metric
                key={id}
                label={id.toUpperCase()}
                value={fmt(v.speedMs / u.speed, 1)}
                unit={`${u.speedName} ${v.basis}`}
              />
            ))}
            {a.vne && (
              <Metric
                label="VNE"
                value={fmt(a.vne.speedMs / u.speed, 1)}
                unit={`${u.speedName} ${a.vne.basis}`}
              />
            )}
          </div>
        </div>
      )}
      <details className="card method-details">
        <summary>
          Methods, Assumptions & Source Documents <span>+</span>
        </summary>
        <p>
          {r?.model.method || "A supported model is needed."}. Normally
          aspirated power uses the Gagg–Ferrar density correction; fuel flow
          uses the entered BSFC coefficient. Propeller thrust uses a
          blade-element model; RPM and blade pitch are solved with engine power.
          CAS/TAS limit conversion uses subsonic pitot relations; IAS needs
          aircraft calibration.
        </p>
        <p>
          Model constants: stock propeller calibration; span efficiency{" "}
          {fmt(s.oswald, 2)}; CD₀ {fmt(r?.model.cd0, 4)}; induced factor k{" "}
          {fmt(r?.model.inducedK, 4)}. Clean CLmax {fmt(s.cleanCLMax, 2)}{" "}
          {a.cleanStallCASMs
            ? "is derived from the documented clean stall CAS."
            : "is editable."}{" "}
          Climb effective-power factor {fmt(s.climbPowerFactor, 3)} is{" "}
          {a.climbReference
            ? "fitted to a separate published best-rate reference"
            : "an editable preliminary assumption"}{" "}
          and combines propeller, RPM and installation effects.
        </p>
        <SourceLinks
          ids={[
            ...a.sources,
            ...engine.sources,
            ...propellers.find((p) => p.id === s.propellerId)!.sources,
            "PISTON_LAPSE",
            "MIT_PROP",
            "NASA_PITOT",
          ]}
        />
        <ul className="muted">
          {a.notes.map((note) => (
            <li key={note}>{uiText(note)}</li>
          ))}
        </ul>
      </details>
    </>
  );
}

function ClimbCharts({
  points,
  units,
  cruiseM,
}: {
  points: ProfilePoint[];
  units: Units;
  cruiseM: number;
}) {
  const profile = useMemo(() => climbProfile(points), [points]);
  const [fraction, setFraction] = useState(0.5);
  if (!profile) return null;
  const { start, end, legs, inspect } = profile;
  const u = displayUnits(units);
  const gain = end.altitudeM - start.altitudeM;
  const duration = end.timeSeconds - start.timeSeconds;
  const current = inspect("altitudeM", start.altitudeM + fraction * gain);
  const selectHeight = (h: number) =>
    setFraction(Math.min(1, Math.max(0, (h - start.altitudeM) / gain)));
  const altitudeLabel = `Altitude MSL (${u.altitudeName})`;
  const rateLabel = `Climb rate (${u.climbName})`;
  const altitudePoints = [start, ...legs.map((leg) => leg.to)].map((p) => ({
    x: (p.timeSeconds - start.timeSeconds) / 60,
    y: p.altitudeM / u.altitude,
  }));
  const ratePoints = legs.flatMap((leg) =>
    [leg.from, leg.to].map((p) => ({
      x: p.altitudeM / u.altitude,
      y: leg.rateMs / u.climb,
    })),
  );
  const rates = ratePoints.map((p) => p.y);
  const low = Math.min(...rates),
    high = Math.max(...rates);
  const margin = Math.max((high - low) * 0.12, high * 0.04);
  const rateDigits = units === "metric" ? 2 : 0;
  const rateText =
    fmt(current.rateMs / u.climb, rateDigits) + " " + u.climbName;
  const altitudeText =
    fmt(current.altitudeM / u.altitude) + " " + u.altitudeName;
  return (
    <section className="card climb-profile" aria-label="Climb profile">
      <div className="card-heading">
        <h3>Climb Profile</h3>
        <span className="muted">
          {end.altitudeM < cruiseM - 0.01 ? "Partial climb · " : ""}
          {fmt(duration / 60, 2)} min ·{" "}
          {fmt(gain / duration / u.climb, rateDigits)} {u.climbName} average
        </span>
      </div>
      <div className="two-cards">
        <Chart
          height={235}
          showLegend={false}
          xLabel="Climb time (min)"
          yLabel={altitudeLabel}
          series={[
            {
              name: "Climb altitude",
              color: "var(--climb-line)",
              fill: true,
              points: altitudePoints,
            },
          ]}
          yDomain={[start.altitudeM / u.altitude, end.altitudeM / u.altitude]}
          marker={{
            x: current.timeSeconds / 60,
            y: current.altitudeM / u.altitude,
            label: altitudeText,
          }}
          onPickX={(minutes) =>
            selectHeight(
              inspect("timeSeconds", start.timeSeconds + minutes * 60)
                .altitudeM,
            )
          }
          digits={duration < 60 ? 2 : 1}
        />
        <Chart
          height={235}
          showLegend={false}
          xLabel={altitudeLabel}
          yLabel={rateLabel}
          series={[
            { name: "Climb rate", color: "var(--accent)", points: ratePoints },
          ]}
          yDomain={[Math.max(0, low - margin), high + margin]}
          marker={{
            x: current.altitudeM / u.altitude,
            y: current.rateMs / u.climb,
            label: rateText,
          }}
          onPickX={(h) => selectHeight(h * u.altitude)}
          digits={units === "metric" ? 2 : 1}
        />
      </div>
      <div className="climb-inspection">
        <label htmlFor="climb-height">Inspect climb</label>
        <input
          id="climb-height"
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Math.round(fraction * 1000)}
          aria-valuetext={altitudeText + " MSL, " + rateText}
          onChange={(ev) => setFraction(Number(ev.target.value) / 1000)}
        />
        <output htmlFor="climb-height">
          <strong>{altitudeText}</strong>
          <span>{fmt(current.timeSeconds / 60, 2)} min</span>
          <strong>{rateText}</strong>
          <span>
            {fmt(current.distanceM / u.distance, 1)} {u.distanceName}
          </span>
          <span>
            {fmt(current.fuelM3 / u.volume, 2)} {u.volumeName} burned
          </span>
        </output>
      </div>
    </section>
  );
}

export function MissionView({
  s,
  set,
  units,
  result,
  onView,
}: {
  s: Scenario;
  set: (v: Partial<Scenario>) => void;
  units: Units;
  result: ReturnType<typeof planTrip>;
  onView: () => void;
}) {
  const u = displayUnits(units);
  const x = result.summary;
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>Climb and Trip</h2>
        </div>
        <button className="button small" disabled={!x} onClick={onView}>
          View in Envelope
        </button>
      </div>
      <div className="card">
        <div className="form-grid four">
          <NumberField
            label="Trip distance"
            value={s.missionDistanceM / u.distance}
            onChange={(n) => set({ missionDistanceM: n * u.distance })}
            unit={u.distanceName}
          />
          <NumberField
            label="Climb speed (EAS)"
            value={s.climbSpeedEASMs / u.speed}
            automatic={s.autoClimbSpeed}
            onAuto={() => set({ autoClimbSpeed: true })}
            onChange={(n) =>
              set({ climbSpeedEASMs: n * u.speed, autoClimbSpeed: false })
            }
            unit={u.speedName}
          />
          <NumberField
            label="Descent rate"
            value={s.descentRateMs / u.climb}
            onChange={(n) => set({ descentRateMs: n * u.climb })}
            unit={u.climbName}
          />
          <NumberField
            label="Descent speed (TAS)"
            unit={u.speedName}
            value={s.descentSpeedMs / u.speed}
            automatic={s.autoDescentSpeed}
            onAuto={() => set({ autoDescentSpeed: true })}
            onChange={(n) =>
              set({ autoDescentSpeed: false, descentSpeedMs: n * u.speed })
            }
          />
          <NumberField
            label="Descent fuel flow"
            value={
              (s.autoDescentFuel && x ? x.descentFuelM3s : s.descentFuelM3s) /
              u.flow
            }
            automatic={s.autoDescentFuel}
            onAuto={() => set({ autoDescentFuel: true })}
            onChange={(n) =>
              set({ descentFuelM3s: n * u.flow, autoDescentFuel: false })
            }
            unit={u.flowName}
          />
          <NumberField
            label="Taxi / start fuel"
            value={s.taxiFuelM3 / u.volume}
            onChange={(n) => set({ taxiFuelM3: n * u.volume })}
            unit={u.volumeName}
          />
          <NumberField
            label="Dep Elev"
            value={s.atmosphere.fieldElevationM / u.altitude}
            onChange={(n) =>
              set({
                atmosphere: {
                  ...s.atmosphere,
                  fieldElevationM: n * u.altitude,
                },
              })
            }
            unit={u.altitudeName}
          />
          <NumberField
            label="Dest Elev"
            value={s.destinationElevationM / u.altitude}
            onChange={(n) => set({ destinationElevationM: n * u.altitude })}
            unit={u.altitudeName}
          />
        </div>
        {(s.autoDescentSpeed || s.autoDescentFuel) && (
          <p className="muted">
            {s.autoDescentSpeed &&
              "Auto speed shows top-of-descent TAS. The profile holds calibrated speed, then slows near the destination. "}
            {s.autoDescentFuel && "Auto fuel flow is the descent average."}
          </p>
        )}
        {x?.extraDrag && (
          <p className="muted">
            Parts of this descent require extra drag at idle.
          </p>
        )}
        {x?.excessPower && (
          <p className="notice">
            Descent requires more than available power. Reduce speed or increase
            descent rate.
          </p>
        )}
      </div>
      {result.error && (
        <div className="notice" role="status">
          {result.error}
        </div>
      )}
      <div className="card">
        <div className="card-heading">
          <div>
            <h3>Flight Profile</h3>
          </div>
          {x && (
            <span
              className={"badge " + (x.reserveMet ? "success" : "attention")}
            >
              {x.reserveMet ? "Reserve met" : "Below planned reserve"}
            </span>
          )}
        </div>
        <Chart
          series={[
            {
              name: "Mission altitude",
              color: "var(--accent)",
              fill: true,
              points: result.points.map((p) => ({
                x: p.timeSeconds / 60,
                y: p.altitudeM / u.altitude,
              })),
            },
          ]}
          xLabel="Elapsed flight time (min)"
          yLabel={`Altitude (${u.altitudeName})`}
        />
      </div>
      <div className="three-cards">
        <div className="card">
          <Metric label="Flight Time" value={x ? time(x.timeSeconds) : "—"} />
        </div>
        <div className="card">
          <Metric
            label="Trip Fuel incl. Taxi"
            value={fmt(x ? x.fuelBurnM3 / u.volume : null, 1)}
            unit={u.volumeName}
          />
        </div>
        <div className="card">
          <Metric
            label="Fuel on Arrival"
            value={fmt(x ? x.remainingM3 / u.volume : null, 1)}
            unit={u.volumeName}
            detail={
              x
                ? `${fmt(x.reserveM3 / u.volume, 1)} ${u.volumeName} planned reserve`
                : undefined
            }
          />
        </div>
      </div>
      <ClimbCharts points={result.points} units={units} cruiseM={s.altitudeM} />
      {result.points.length > 0 && (
        <details className="card method-details profile-checkpoints">
          <summary>
            Profile Checkpoints ({result.points.length})
            <span aria-hidden="true">+</span>
          </summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Phase</th>
                  <th>Altitude ({u.altitudeName})</th>
                  <th>Time (min)</th>
                  <th>Fuel burned ({u.volumeName})</th>
                  <th>Weight ({u.massName})</th>
                </tr>
              </thead>
              <tbody>
                {result.points.map((p, i) => (
                  <tr key={i}>
                    <td>{p.phase}</td>
                    <td>{fmt(p.altitudeM / u.altitude)}</td>
                    <td>{fmt(p.timeSeconds / 60, 1)}</td>
                    <td>{fmt(p.fuelBurnM3 / u.volume, 1)}</td>
                    <td>{fmt(p.massKg / u.mass)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </>
  );
}

export function BenchmarkTable({
  allAircraft,
  allEngines,
}: {
  allAircraft: Aircraft[];
  allEngines: Engine[];
}) {
  const results = benchmarks.map((b) => {
    const a = allAircraft.find((x) => x.id === b.aircraftId)!,
      e = allEngines.find((x) => x.id === a.engineId)!;
    const s: Scenario = {
      ...defaultScenario(a),
      altitudeM: b.altitudeM,
      objective: "selected",
      powerFraction: b.powerFraction,
    };
    const fit = analyze(a, e, e, s);
    const model = fit.result?.model;
    const p = model
      ? solveCruise(
          a,
          e,
          model,
          b.massKg,
          atmosphereAt(s.atmosphere, b.altitudeM),
          s,
        )
      : null;
    return { b, a, p, error: p ? (p.speedMs / b.tasMs - 1) * 100 : null };
  });
  return (
    <div className="card table-card">
      <div className="card-heading">
        <div>
          <h3>Independent Reference Checks</h3>
          <p>
            Points excluded from the selected cruise fit. These samples do not
            establish accuracy across the flight envelope.
          </p>
        </div>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Reference</th>
              <th>Published TAS</th>
              <th>Calculated TAS</th>
              <th>Difference</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {results.map(({ b, a, p, error }, i) => (
              <tr key={i}>
                <td>
                  {a.name}
                  <small>
                    {fmt(b.altitudeM / U.ft)} ft ·{" "}
                    {fmt(b.powerFraction * 100, 1)}%
                  </small>
                </td>
                <td>{fmt(b.tasMs / U.knot, 1)} kt</td>
                <td>{fmt(p ? p.speedMs / U.knot : null, 1)} kt</td>
                <td>{fmt(error, 1)}%</td>
                <td>
                  <a
                    href={sources[b.source].url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {b.locator} ↗
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ClimbBenchmarkTable({
  allAircraft,
  allEngines,
}: {
  allAircraft: Aircraft[];
  allEngines: Engine[];
}) {
  const rows = climbBenchmarks.map((b) => {
    const a = allAircraft.find((a) => a.id === b.aircraftId)!,
      e = allEngines.find((e) => e.id === a.engineId)!,
      s = defaultScenario(a);
    const result = analyze(a, e, e, s).result;
    const predicted = result
      ? bestClimb(
          a,
          e,
          result.model,
          b.massKg,
          atmosphereAt(s.atmosphere, b.altitudeM),
          s,
        )
      : null;
    return { b, a, predicted };
  });
  return (
    <div className="card table-card">
      <div className="card-heading">
        <div>
          <h3>Climb Reference Checks</h3>
          <p>
            Higher-altitude points held out from the sea-level effective-power
            fit.
          </p>
        </div>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Aircraft / altitude</th>
              <th>Published climb</th>
              <th>Calculated climb</th>
              <th>Difference</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ b, a, predicted }, i) => (
              <tr key={i}>
                <td>
                  {a.name}
                  <small>{fmt(b.altitudeM / U.ft)} ft · 2550 lb · ISA</small>
                </td>
                <td>{fmt((b.rateMs / U.ft) * 60)} ft/min</td>
                <td>
                  {fmt(predicted ? (predicted.rateMs / U.ft) * 60 : null)}{" "}
                  ft/min
                </td>
                <td>
                  {fmt(
                    predicted ? (predicted.rateMs / b.rateMs - 1) * 100 : null,
                    1,
                  )}
                  %
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
