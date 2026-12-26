import { flapEffects } from "../core/flaps";
import type { Ref, ComponentProps } from "react";
import { useEffect, useMemo, useState, useImperativeHandle } from "react";
import { scenarioPoint, tripTrace, temperatureOffset } from "./scenario";
import type { TripPoint } from "./scenario";
import type { ProfilePoint } from "../core/mission";
import type { Atmosphere, Scenario, Units } from "../core/types";
import { searchAircraft } from "./aircraft";
import {
  engineBands,
  testConditions,
  testLayers,
  totalTemperature,
} from "./testConditions";
// import { ProbePanel } from "./ProbePanel";
// import type { ProbeLibrary } from "./probeCases";
import { toolUnits } from "./toolUnits";
import { Field, Metric, NumberField } from "../components/Fields";
import { U } from "../core/units";
import {
  AirDataCalculator,
  AirDataInputs,
  solveCalculator,
} from "./AirDataCalculator";
import type { CalculatorState, AirDataResult } from "./airdata";
import { standardAtmosphere } from "./airdata";
import type { AirDataPoint } from "./airdata";
import { EnvelopeChart, icingColors } from "./EnvelopeChart";
import {
  axisSpeed,
  speedAxes,
  cruisePoints,
  defaultEnvelopeAircraft,
  envelopeAircraft,
  envelopeSources,
  insideEnvelope,
  pointAt,
  referenceCeiling,
  settingsForAircraft,
  validateEnvelope,
} from "./envelope";
import type { EnvelopeSettings, PlotPoint, SpeedAxis } from "./envelope";
import {
  icingConditions,
  icingSources,
  icingWindows,
  probeCondition,
  validateIcing,
} from "./icing";
import type { IcingSettings } from "./icing";

import {
  readToolSession,
  saveToolSession,
  standardWindowIds as windowIds,
} from "./session";
function ScaledField({
  factor,
  value,
  min,
  max,
  onChange,
  ...props
}: ComponentProps<typeof NumberField> & { factor: number }) {
  return (
    <NumberField
      {...props}
      value={value * factor}
      min={min === undefined ? undefined : min * factor}
      max={max === undefined ? undefined : max * factor}
      onChange={(n) => onChange(n / factor)}
    />
  );
}
const number = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined || !Number.isFinite(n)
    ? "—"
    : n.toLocaleString(undefined, { maximumFractionDigits: digits });
const toolTabs = ["envelope", "icing", "calculator"];
export interface FlightToolsHandle {
  view: (
    s: Scenario,
    target: "envelope" | "icing",
    massKg: number,
    at: Atmosphere,
    tasMs: number,
    points?: ProfilePoint[],
  ) => void;
}
export function FlightTools({
  ref,
  tab,
  units,
  onNavigate,
}: {
  ref: Ref<FlightToolsHandle>;
  tab: string;
  units: Units;
  onNavigate: (tab: "envelope" | "icing") => void;
}) {
  const u = toolUnits(units);
  const [query, setQuery] = useState("");
  const matches = searchAircraft(query);
  const [initial] = useState(readToolSession);
  // AS5562 panel parked. Restore its imports, state and JSX together.
  // const [probeLibrary, setProbeLibrary] = useState<ProbeLibrary | null>(null);
  const [savedSettings, setSettings] = useState<EnvelopeSettings>(
    initial.settings,
  );
  type Inspection = PlotPoint & { probeOffset?: number };
  const [inspection, selectPoint] = useState<Inspection | null>(null);
  const probeOffset = inspection?.probeOffset;
  // A probe preview supplies its own atmosphere without changing the saved profile.
  const settings = useMemo(
    () =>
      probeOffset === undefined
        ? savedSettings
        : { ...savedSettings, isaOffsetC: probeOffset },
    [savedSettings, probeOffset],
  );
  const [icing, setIcing] = useState<IcingSettings>(initial.icing);
  const [calculator, setCalculator] = useState<CalculatorState>(
    initial.calculator,
  );
  const [calculatorPoint, setCalculatorPoint] = useState<AirDataPoint | null>(
    initial.calculatorPoint,
  );
  const [snapshot, setSnapshot] = useState<{
    point: AirDataPoint;
    trace: TripPoint[];
  } | null>(null);
  const marker = snapshot?.point ?? calculatorPoint;
  const [showTrace, setShowTrace] = useState(false);
  const tracing = tab === "envelope" && !!snapshot?.trace.length && showTrace;
  useImperativeHandle(ref, () => ({
    view(s, target, massKg, at, tasMs, points) {
      const aircraft = envelopeAircraft.find((x) => x.gaId === s.aircraftId)!;
      const point = scenarioPoint(
        at,
        tasMs,
        calculator.recovery > 0 && calculator.recovery <= 1
          ? calculator.recovery
          : 1,
      );
      const trace = points ? tripTrace(s, points) : [];
      const flaps = flapEffects(s);
      setSnapshot({ point, trace });
      setShowTrace(!!points);
      setCalculatorPoint(null);
      setInspection(null);
      setQuery("");
      setSettings({
        ...settingsForAircraft(aircraft, settings),
        weightFraction: massKg / aircraft.mtowKg,
        clMaxClean: flaps.clMax,
        flapLimitKcas: flaps.vfeKcas,
        clMaxLanding:
          s.flapPosition === "auto"
            ? Math.max(aircraft.clMaxLanding, s.cleanCLMax)
            : flaps.clMax,
        isaOffsetC: temperatureOffset(point),
      });
      onNavigate(target);
      window.scrollTo({ top: 0 });
    },
  }));
  const [draft, setDraft] = useState<{
    state: CalculatorState;
    result: AirDataResult;
  } | null>(null);
  function setInspection(point: Inspection | null) {
    selectPoint(point);
    setDraft(null);
  }
  const [visibleIcing, setVisibleIcing] = useState<string[]>(
    initial.visibleIcing,
  );
  useEffect(() => {
    saveToolSession({
      settings: savedSettings,
      icing,
      calculator,
      calculatorPoint,
      visibleIcing,
    });
  }, [savedSettings, icing, calculator, calculatorPoint, visibleIcing]);
  const a =
    envelopeAircraft.find((x) => x.id === settings.aircraftId) ??
    defaultEnvelopeAircraft;
  const name = `${a.make} ${a.model} · ${a.variant}`;
  const errors = validateEnvelope(settings),
    icingErrors = validateIcing(icing);
  if (!errors.length && referenceCeiling(a, settings) < 1000)
    errors.push(
      "Reference weight and lift settings leave no usable speed/altitude envelope.",
    );
  const inspectionResult = useMemo(() => {
    if (inspection) {
      try {
        return {
          point: pointAt(
            settings,
            inspection.mach,
            inspection.altitudeFt,
            inspection.probeOffset !== undefined ? 1 : calculator.recovery,
          ),
          error: "",
        };
      } catch (error) {
        return { point: null, error: (error as Error).message };
      }
    }
    return { point: marker, error: "" };
  }, [inspection, settings, calculator.recovery, marker]);
  const activePoint = draft ? draft.result.point : inspectionResult.point;
  const conditions = useMemo(
    () => (activePoint ? icingConditions(activePoint, icing) : []),
    [activePoint, icing],
  );
  const tests =
    activePoint && tab === "icing"
      ? testConditions(activePoint, visibleIcing)
      : [];
  const probe = useMemo(
    () =>
      activePoint && !icingErrors.length
        ? probeCondition(activePoint, icing)
        : null,
    [activePoint, icing, icingErrors.length],
  );
  const set = (patch: Partial<EnvelopeSettings>) =>
    setSettings((s) => ({ ...s, ...patch }));
  const setIce = (patch: Partial<IcingSettings>) =>
    setIcing((s) => ({ ...s, ...patch }));
  const changeAircraft = (id: string) => {
    setQuery("");
    const chosen = envelopeAircraft.find((x) => x.id === id)!;
    // Keep the atmospheric condition when comparing it against a new airframe.
    if (tab !== "icing") setInspection(null);
    else if (
      activePoint &&
      !calculatorPoint &&
      !draft &&
      probeOffset === undefined
    )
      setInspection({
        mach: activePoint.mach,
        altitudeFt: activePoint.pressureAltitude,
        name: "Selected Point",
      });
    setSnapshot(null);
    setSettings(settingsForAircraft(chosen, savedSettings));
  };
  const makes = [...new Set(envelopeAircraft.map((x) => x.make))].sort();
  const models = [
    ...new Set(
      envelopeAircraft.filter((x) => x.make === a.make).map((x) => x.model),
    ),
  ].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const variants = envelopeAircraft.filter(
    (x) => x.make === a.make && x.model === a.model,
  );
  function show(point: AirDataPoint, target: "envelope" | "icing") {
    setCalculatorPoint(point);
    setSnapshot(null);
    setInspection(null);
    setDraft({
      state: calculator,
      result: { point, status: "solved", conflicts: [], message: "" },
    });
    set({ isaOffsetC: temperatureOffset(point) });
    onNavigate(target);
    window.scrollTo({ top: 0 });
  }
  if (!toolTabs.includes(tab)) return null;
  if (tab === "calculator")
    return (
      <AirDataCalculator
        units={units}
        state={calculator}
        onChange={setCalculator}
        onShow={show}
        aircraftName={name}
      />
    );
  const mode = tab as "envelope" | "icing";
  const safeInspection = inspection && activePoint ? inspection : null;
  const axis = settings.speedAxis;
  const isa =
    Math.abs(
      activePoint ? temperatureOffset(activePoint) : settings.isaOffsetC,
    ) < 1e-6;
  const coordinate = (v: number) => String(Number(v.toFixed(5)));
  const editor: CalculatorState = draft?.state ?? {
    values: activePoint
      ? {
          [axis]: coordinate(activePoint[axis]),
          pressureAltitude: coordinate(activePoint.pressureAltitude),
          ...(!isa ? { sat: coordinate(activePoint.sat) } : {}),
        }
      : {},
    assumeIsa: isa,
    recovery: activePoint?.recovery ?? calculator.recovery,
  };
  function editPoint(state: CalculatorState) {
    const result = solveCalculator(state);
    setDraft({ state, result });
    const p = result.point;
    if (!p) return;
    if (probeOffset !== undefined && inspection) {
      selectPoint({
        ...inspection,
        mach: p.mach,
        altitudeFt: p.pressureAltitude,
        probeOffset: temperatureOffset(p),
      });
      return;
    }
    set({ isaOffsetC: state.assumeIsa ? 0 : temperatureOffset(p) });
    if (calculatorPoint && !inspection) {
      setCalculator(state);
      setCalculatorPoint(p);
    } else {
      if (state.recovery !== calculator.recovery)
        setCalculator({ ...calculator, recovery: state.recovery });
      selectPoint({
        mach: p.mach,
        altitudeFt: p.pressureAltitude,
        name: "Selected Point",
      });
    }
  }
  const checkbox = (id: string, name: string, color: string) => (
    <label className="checkbox-field" key={id}>
      <input
        type="checkbox"
        checked={visibleIcing.includes(id)}
        onChange={(e) =>
          setVisibleIcing(
            e.target.checked
              ? [...visibleIcing, id]
              : visibleIcing.filter((x) => x !== id),
          )
        }
      />
      <i style={{ background: color }} />
      {name}
    </label>
  );
  return (
    <section className="flight-tools" aria-labelledby="flight-tool-title">
      <div className="section-heading">
        <div>
          <h2 id="flight-tool-title">
            {mode === "envelope" ? "Flight Envelope" : "Icing"}
          </h2>
          <p className="muted">
            {mode === "envelope"
              ? "Aircraft operating limits, climb / arrival speed schedules and cruise points."
              : "Aircraft envelope with icing specification windows at the selected SAT profile."}
          </p>
        </div>
        <div
          className="segmented speed-axis"
          role="group"
          aria-label="Horizontal axis"
        >
          {(Object.keys(speedAxes) as SpeedAxis[]).map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={axis === key}
              className={axis === key ? "active" : ""}
              onClick={() => {
                if (activePoint && key !== axis) setDraft(null);
                set({ speedAxis: key });
              }}
            >
              {speedAxes[key]}
            </button>
          ))}
        </div>
      </div>
      <div className="card envelope-selectors">
        <div
          className="field aircraft-find"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setQuery("");
          }}
        >
          <label htmlFor="aircraft-find">Find aircraft</label>
          <input
            id="aircraft-find"
            type="search"
            placeholder="Model or variant…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQuery("");
              if (e.key === "Enter" && matches.length)
                changeAircraft(matches[0].id);
            }}
          />
          {query && (
            <div className="aircraft-matches">
              {!matches.length && <p>No matching aircraft</p>}
              {matches.map((x) => (
                <button
                  type="button"
                  key={x.id}
                  onClick={() => changeAircraft(x.id)}
                >
                  {x.make} {x.model} · {x.variant}
                </button>
              ))}
            </div>
          )}
        </div>
        <Field label="Aircraft make">
          <select
            aria-label="Aircraft make"
            value={a.make}
            onChange={(e) =>
              changeAircraft(
                envelopeAircraft.find((x) => x.make === e.target.value)!.id,
              )
            }
          >
            {makes.map((make) => (
              <option key={make}>{make}</option>
            ))}
          </select>
        </Field>
        <Field label="Aircraft model">
          <select
            aria-label="Aircraft model"
            value={a.model}
            onChange={(e) =>
              changeAircraft(
                envelopeAircraft.find(
                  (x) => x.make === a.make && x.model === e.target.value,
                )!.id,
              )
            }
          >
            {models.map((model) => (
              <option key={model}>{model}</option>
            ))}
          </select>
        </Field>
        <Field label="Aircraft variant">
          <select
            aria-label="Aircraft variant"
            value={a.id}
            onChange={(e) => changeAircraft(e.target.value)}
          >
            {variants.map((x) => (
              <option key={x.id} value={x.id}>
                {x.variant}
              </option>
            ))}
          </select>
        </Field>
        <ScaledField
          factor={u.temperatureScale}
          label="ISA temperature offset"
          value={settings.isaOffsetC}
          onChange={(isaOffsetC) => {
            setDraft(null);
            if (inspection && probeOffset !== undefined)
              selectPoint({ ...inspection, probeOffset: undefined });
            set({ isaOffsetC });
          }}
          unit={u.temperatureName}
          min={-180}
          max={200}
        />
      </div>
      <div className="envelope-summary">
        <span>
          {a.referenceOnly
            ? "Reference speed limit"
            : a.mmo === null
              ? "VNE"
              : "VMO"}{" "}
          <strong>
            {number(a.vmoKcas * u.speedFactor, 1)}{" "}
            {units === "aviation"
              ? "K" + (a.basis ?? "CAS")
              : u.speedName + " " + (a.basis ?? "CAS")}
          </strong>
        </span>
        {settings.flapLimitKcas && (
          <span>
            VFE{" "}
            <strong>
              {number(settings.flapLimitKcas * u.speedFactor, 1)}{" "}
              {units === "aviation" ? "KCAS" : u.speedName + " CAS"}
            </strong>
          </span>
        )}
        {a.mmo !== null && (
          <span>
            MMO <strong>{a.mmo.toFixed(3)}</strong>
          </span>
        )}
        <span>
          {a.referenceOnly ? "Reference altitude" : "Altitude"}{" "}
          <strong>
            {number(a.ceilingFt * u.height, 0)} {u.altitudeName}
          </strong>
        </span>
        <span>
          Reference weight{" "}
          <strong>
            {number((a.mtowKg * settings.weightFraction) / u.mass, 0)}{" "}
            {u.massName}
          </strong>
        </span>
      </div>
      {errors.length > 0 && (
        <div className="notice error" role="alert">
          {errors.join(" ")}
        </div>
      )}
      {mode === "envelope" ? (
        <div className="envelope-controls">
          {!!snapshot?.trace.length && (
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={showTrace}
                onChange={(e) => setShowTrace(e.target.checked)}
              />
              Trip profile
            </label>
          )}
          {!tracing && (
            <>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={settings.showClimb}
                  onChange={(e) => set({ showClimb: e.target.checked })}
                />
                Climb profiles
              </label>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={settings.showArrival}
                  onChange={(e) => set({ showArrival: e.target.checked })}
                />
                Arrival + approach profiles
              </label>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={settings.showCruise}
                  onChange={(e) => set({ showCruise: e.target.checked })}
                />
                Cruise settings
              </label>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={settings.showClean}
                  onChange={(e) => set({ showClean: e.target.checked })}
                />
                Clean lift boundary
              </label>
            </>
          )}
        </div>
      ) : (
        <>
          <div
            className="icing-layer-controls"
            role="group"
            aria-label="Icing windows"
          >
            {windowIds.map((id) => {
              const w = icingWindows.find((x) => x.id === id)!;
              return checkbox(id, w.name, icingColors[id]);
            })}
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={icing.includeExtension}
                onChange={(e) => setIce({ includeExtension: e.target.checked })}
              />
              Intermittent possible extent
            </label>
          </div>
          <div
            className="icing-layer-controls"
            role="group"
            aria-label="Engine, probe and precipitation layers"
          >
            {testLayers.map((layer) =>
              checkbox(layer.id, layer.name, layer.color),
            )}
          </div>
          {visibleIcing.includes("engine-ice") && (
            <div className="test-legend">
              {Object.values(engineBands).map((b) => (
                <span key={b.name}>
                  <i style={{ background: b.color }} />
                  {b.name}
                </span>
              ))}
            </div>
          )}
        </>
      )}
      {!errors.length && (
        <div className="card envelope-plot-card">
          <EnvelopeChart
            units={units}
            a={a}
            settings={settings}
            mode={mode}
            visibleIcing={visibleIcing}
            includeExtension={icing.includeExtension}
            takeoffSurfaceFt={icing.takeoffSurfaceFt}
            calculatorPoint={
              draft && !activePoint && !inspection ? null : marker
            }
            markerLabel={snapshot ? "Cruise" : "Calculator"}
            trace={tracing ? snapshot!.trace : undefined}
            inspection={safeInspection}
            onInspect={(point) =>
              setInspection(point && { ...point, probeOffset })
            }
          />
        </div>
      )}
      {mode === "envelope" && (
        <div className="envelope-legend">
          {tracing ? (
            <>
              <span className="profile-key climb-key">Trip climb</span>
              <span className="cruise-key">Cruise</span>
              <span className="profile-key arrival-key">Descent</span>
            </>
          ) : (
            <>
              <span className="profile-key climb-key">Climb</span>
              <span className="profile-key arrival-key">
                Arrival + approach
              </span>
              <span>Minimum ┄ · Medium ━ · Maximum ┅</span>
              <span className="cruise-key">1–5 Cruise settings</span>
            </>
          )}
        </div>
      )}
      {mode === "envelope" &&
        !tracing &&
        settings.showCruise &&
        !errors.length && (
          <div className="cruise-settings">
            {cruisePoints(a, settings).map((p, i) => (
              <button
                className="button small"
                key={p.name}
                onClick={() => setInspection(p)}
              >
                {i + 1}. {p.name}
                <small>
                  {axis === "mach"
                    ? "M " + p.mach.toFixed(3)
                    : number(axisSpeed(settings, p), 1) +
                      " " +
                      speedAxes[axis]}{" "}
                  · {number(p.altitudeFt * u.height, 0)} {u.altitudeName}
                </small>
              </button>
            ))}
          </div>
        )}
      <div className="card inspection-panel">
        <div className="card-heading">
          <div>
            <h3>
              {inspection?.name ??
                (snapshot
                  ? "Flight Condition"
                  : calculatorPoint
                    ? "Calculator Point"
                    : "Inspect Flight Condition")}
            </h3>
            <p>
              Click the chart or edit a value below. Clear inputs to use a
              different combination.
            </p>
          </div>
          {activePoint && !errors.length && (
            <span className="badge">
              {insideEnvelope(a, settings, activePoint)
                ? "Within reference envelope"
                : "Outside reference envelope"}
            </span>
          )}
        </div>
        <div data-testid="inspected-airdata">
          <AirDataInputs
            inline
            units={units}
            state={editor}
            onChange={editPoint}
            result={
              draft?.result ?? {
                point: activePoint,
                status: activePoint ? "solved" : "incomplete",
                message: inspectionResult.error,
                conflicts: [],
              }
            }
          />
          <div className="point-actions">
            {(inspection || (draft && !calculatorPoint)) && (
              <button
                className="text-button"
                onClick={() => setInspection(null)}
              >
                Clear inspection
              </button>
            )}
            {snapshot && (
              <button
                className="text-button"
                onClick={() => {
                  setSnapshot(null);
                  setDraft(null);
                }}
              >
                Clear scenario
              </button>
            )}
            {calculatorPoint && (
              <button
                className="text-button"
                onClick={() => {
                  setCalculatorPoint(null);
                  setDraft(null);
                }}
              >
                Clear calculator point
              </button>
            )}
          </div>
        </div>
        {!draft && inspection && !activePoint && (
          <p className="notice" role="status">
            {inspectionResult.error}
          </p>
        )}
        {activePoint &&
          Math.abs(
            activePoint.sat -
              (standardAtmosphere(activePoint.pressureAltitude * U.ft)
                .temperatureK -
                273.15 +
                settings.isaOffsetC),
          ) > 0.05 && (
            <p className="muted">
              {snapshot ? "Scenario" : "Calculator"} SAT{" "}
              {number(u.convert("sat", activePoint.sat), 1)} {u.temperatureName}{" "}
              differs from the current overlay temperature profile.
            </p>
          )}
      </div>
      {mode === "icing" && (
        <>
          <div className="card">
            <div className="card-heading">
              <div>
                <h3>Icing Condition Inputs</h3>
                <p>
                  Droplet size and cloud extent select a condition within each
                  specification window.
                </p>
              </div>
            </div>
            <div className="icing-inputs">
              <NumberField
                label="Appendix C mean effective diameter"
                value={icing.medUm}
                onChange={(medUm) => setIce({ medUm })}
                unit="μm"
                min={15}
                max={50}
              />
              <Field label="Appendix O MVD group">
                <select
                  aria-label="Appendix O MVD group"
                  value={icing.sldMvd}
                  onChange={(e) =>
                    setIce({ sldMvd: e.target.value as "small" | "large" })
                  }
                >
                  <option value="small">MVD &lt;40 μm</option>
                  <option value="large">MVD &gt;40 μm</option>
                </select>
              </Field>
              <ScaledField
                factor={u.length}
                label="Continuous / SLD / crystal cloud length"
                value={icing.extentNm}
                onChange={(extentNm) => setIce({ extentNm })}
                unit={u.distanceName}
                min={0.1}
              />
              <ScaledField
                factor={u.length}
                label="Intermittent cloud length"
                value={icing.intermittentExtentNm}
                onChange={(intermittentExtentNm) =>
                  setIce({ intermittentExtentNm })
                }
                unit={u.distanceName}
                min={0.26}
                max={5.21}
              />
              <ScaledField
                factor={u.height}
                label="Takeoff surface pressure altitude"
                value={icing.takeoffSurfaceFt}
                onChange={(takeoffSurfaceFt) => setIce({ takeoffSurfaceFt })}
                unit={u.altitudeName}
                min={-1500}
                max={20000}
              />
            </div>
            {icingErrors.length > 0 && (
              <p className="notice error" role="alert">
                {icingErrors.join(" ")}
              </p>
            )}
          </div>
          <div className="card table-card icing-results">
            <div className="card-heading">
              <div>
                <h3>Conditions at Selected Point</h3>
                <p>
                  LWC / IWC / TWC in g/m³ · Freestream water flux before
                  collection
                </p>
              </div>
            </div>
            {activePoint ? (
              <div className="table-scroll">
                <table data-testid="icing-conditions">
                  {conditions.length > 0 &&
                    !conditions.some((row) => row.inside) && (
                      <caption>
                        No icing window in Appendix C, O or D / P covers this
                        pressure altitude and SAT.
                      </caption>
                    )}
                  <thead>
                    <tr>
                      <th>Specification</th>
                      <th>Icing Window</th>
                      <th>LWC</th>
                      <th>IWC</th>
                      <th>TWC</th>
                      <th>
                        Water flux
                        <br />
                        {u.fluxName}
                      </th>
                      <th>Particles / exposure</th>
                    </tr>
                  </thead>
                  <tbody>
                    {conditions.map((row) => (
                      <tr key={row.id} data-icing-condition={row.id}>
                        <td>
                          <strong>{row.name}</strong>
                          <small>{row.note}</small>
                        </td>
                        <td>{row.inside ? "Inside" : "Outside"}</td>
                        <td>{number(row.lwc, 3)}</td>
                        <td>{number(row.iwc, 3)}</td>
                        <td>{number(row.twc, 3)}</td>
                        <td>
                          {number(
                            row.waterFlux === null
                              ? null
                              : row.waterFlux * u.fluxScale,
                            6,
                          )}
                        </td>
                        <td>
                          {row.particle}
                          <small>
                            {row.extentNm === null ? (
                              <>
                                Surface to {number(1500 * u.height, 1)}{" "}
                                {u.altitudeName} AGL
                              </>
                            ) : (
                              <>
                                {number(row.extentNm * u.length, 2)}{" "}
                                {u.distanceName} ·{" "}
                                {number(
                                  row.exposureSeconds === null
                                    ? null
                                    : row.exposureSeconds / 60,
                                  2,
                                )}{" "}
                                min at TAS
                              </>
                            )}
                          </small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="empty-state">
                Select a point on the chart to display icing conditions.
              </p>
            )}
          </div>
          {activePoint && tests.length > 0 && (
            <div className="card table-card test-results">
              <div className="card-heading">
                <div>
                  <h3>Test Conditions at Selected Point</h3>
                  <p>
                    Water content in g/m³ · Freestream flux in {u.fluxName}
                    {visibleIcing.includes("engine-ice") && (
                      <>
                        {" "}
                        · Ideal TAT{" "}
                        {number(
                          u.convert(
                            "tat",
                            totalTemperature(activePoint.sat, activePoint.mach),
                          ),
                          2,
                        )}{" "}
                        {u.temperatureName}
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="table-scroll">
                <table data-testid="test-conditions">
                  <thead>
                    <tr>
                      <th>Test</th>
                      <th>Region</th>
                      <th>Water Content</th>
                      <th>Water Flux</th>
                      <th>Particles</th>
                      <th>Exposure</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tests.map((r, i) => (
                      <tr key={r.layer + i} data-test-layer={r.layer}>
                        <td>
                          <strong>{r.name}</strong>
                          <small>
                            {typeof r.basis === "string" ? (
                              r.basis
                            ) : "maxFt" in r.basis ? (
                              <>
                                0–{number(r.basis.maxFt * u.height, 1)}{" "}
                                {u.altitudeName}
                              </>
                            ) : (
                              <>
                                {number(u.convert("tat", r.basis.tat.min), 1)}{" "}
                                to{" "}
                                {number(u.convert("tat", r.basis.tat.max), 1)}{" "}
                                {u.temperatureName} TAT
                              </>
                            )}
                          </small>
                        </td>
                        <td>{r.inside ? "Inside" : "Outside"}</td>
                        <td>
                          {r.content} {number(r.water, 3)}
                        </td>
                        <td>
                          {number(
                            r.flux === null ? null : r.flux * u.fluxScale,
                            6,
                          )}
                        </td>
                        <td>{r.particles}</td>
                        <td>
                          {r.extentNm !== undefined && (
                            <>
                              {number(r.extentNm * u.length, 2)}{" "}
                              {u.distanceName} ·{" "}
                            </>
                          )}
                          {r.duration ??
                            (r.seconds === null
                              ? "—"
                              : number(r.seconds, 1) + " s")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {visibleIcing.includes("amc-probe") && (
                <p className="muted">
                  AMC regions follow the encounter ranges in §12. Dashes within
                  a region indicate points beyond the published water-content
                  curves.
                </p>
              )}
            </div>
          )}
          {/* <ProbePanel
            key={a.id}
            library={probeLibrary}
            onLoad={(library) => {
              setProbeLibrary(library);
              if (!library && probeOffset !== undefined) setInspection(null);
            }}
            units={units}
            cruiseFt={Math.min(a.ceilingFt, settings.cruiseAltitudeFt)}
            onPlot={(point) => {
              setInspection({
                probeOffset: temperatureOffset(point),
                name: "Probe Test Point",
                mach: point.mach,
                altitudeFt: point.pressureAltitude,
              });
              document
                .querySelector('[data-testid="icing-chart"]')
                ?.scrollIntoView({ block: "center" });
            }}
          /> */}
          <div className="card probe-panel">
            <div className="card-heading">
              <div>
                <h3>FAA Peak Water and Custom Probe Cases</h3>
                <p>Exploratory conditions at the selected flight point.</p>
              </div>
            </div>
            <div className="icing-inputs">
              <NumberField
                label="Installation concentration factor"
                value={icing.concentration}
                onChange={(concentration) => setIce({ concentration })}
                min={0.01}
              />
              <NumberField
                label="Probe ice MMD"
                value={icing.probeMmd}
                onChange={(probeMmd) => setIce({ probeMmd })}
                unit="μm"
                min={1}
              />
              <NumberField
                label="Probe exposure time"
                value={icing.probeMinutes}
                onChange={(probeMinutes) => setIce({ probeMinutes })}
                unit="min"
                min={0.01}
              />
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={icing.probeOverride}
                  onChange={(e) => setIce({ probeOverride: e.target.checked })}
                />
                Use custom probe water contents
              </label>
            </div>
            {icing.probeOverride && (
              <div className="form-grid two">
                <NumberField
                  label="Probe freestream LWC"
                  value={icing.probeLwc}
                  onChange={(probeLwc) => setIce({ probeLwc })}
                  unit="g/m³"
                  min={0}
                />
                <NumberField
                  label="Probe freestream IWC"
                  value={icing.probeIwc}
                  onChange={(probeIwc) => setIce({ probeIwc })}
                  unit="g/m³"
                  min={0}
                />
              </div>
            )}
            {probe && (
              <>
                <div className="icing-inputs" data-testid="probe-condition">
                  <Metric
                    label="Freestream LWC"
                    value={number(probe.lwc, 3)}
                    unit="g/m³"
                  />
                  <Metric
                    label="Freestream IWC"
                    value={number(probe.iwc, 3)}
                    unit="g/m³"
                  />
                  <Metric
                    label="Local TWC"
                    value={number(probe.localTwc, 3)}
                    unit="g/m³"
                  />
                  <Metric
                    label="Local Water Flux"
                    value={number(
                      probe.massFlux === null
                        ? null
                        : probe.massFlux * u.fluxScale,
                      6,
                    )}
                    unit={u.fluxName}
                  />
                </div>
                <p className="muted">
                  {probe.method}. {number(probe.durationSeconds, 0)} s · MMD{" "}
                  {number(probe.mmd, 0)} μm.
                </p>
                {probe.twc === null && (
                  <p className="muted">
                    This point is outside the Appendix D / P window. Enter a
                    custom probe case for conditions beyond its boundary.
                  </p>
                )}
              </>
            )}
          </div>
        </>
      )}
      <details className="card envelope-model">
        <summary>Envelope Model and Profile Settings</summary>
        <div className="icing-inputs">
          <NumberField
            label="Reference weight fraction"
            value={settings.weightFraction * 100}
            onChange={(n) => set({ weightFraction: n / 100 })}
            unit="% MTOW"
            min={0}
          />
          <NumberField
            label="Clean CLmax"
            value={settings.clMaxClean}
            onChange={(clMaxClean) => set({ clMaxClean })}
            min={0.5}
            max={4}
          />
          <NumberField
            label="Landing CLmax"
            value={settings.clMaxLanding}
            onChange={(clMaxLanding) => set({ clMaxLanding })}
            min={0.5}
            max={4}
          />
          <ScaledField
            factor={u.height}
            label="Configuration transition altitude"
            value={settings.transitionFt}
            onChange={(transitionFt) => set({ transitionFt })}
            unit={u.altitudeName}
            min={500}
            max={15000}
          />
          <ScaledField
            factor={u.height}
            label="Profile top altitude"
            value={settings.cruiseAltitudeFt}
            onChange={(cruiseAltitudeFt) => set({ cruiseAltitudeFt })}
            unit={u.altitudeName}
            min={1000}
            max={a.ceilingFt}
          />
        </div>
        <p>
          The outer boundary combines speed / altitude limits and a 1g lift
          model at the selected weight. Landing CLmax transitions to clean CLmax
          over the specified altitude. The clean lift curve is separate. Thrust,
          buffet, maneuver margins, flap-speed restrictions and time histories
          are not modeled.
        </p>
        <p>{a.note}</p>
        <p>
          {a.model === "Concorde"
            ? "Concorde’s climb and arrival schedules are modeled around its published speed limits."
            : a.scheduleSource
              ? "The medium climb schedule uses the linked published baseline; minimum/maximum schedules vary it and remain inside the reference boundary."
              : "Climb and arrival speed schedules are constructed from the family controls and reference lift boundary."}{" "}
          Arrival deceleration and the five cruise points are generated
          reference settings.
        </p>
      </details>
      <details className="card explorer-sources">
        <summary>Sources</summary>
        <ul>
          {a.sources.map((id) => {
            const source = envelopeSources[id as keyof typeof envelopeSources];
            return (
              <li key={id}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.title}
                </a>
                <small>{source.note}</small>
              </li>
            );
          })}
          {mode === "icing" &&
            Object.values(icingSources).map((source) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.title}
                </a>
                <small>{source.figures}</small>
              </li>
            ))}
        </ul>
      </details>
    </section>
  );
}
