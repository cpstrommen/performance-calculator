import { E6B } from "./E6B";
import type { Units } from "../core/types";
import { U } from "../core/units";
import { toolUnits } from "./toolUnits";
import { useId, useMemo } from "react";
import { NumberField } from "../components/Fields";
import { airDataFields, solveAirData } from "./airdata";
import type {
  AirDataResult,
  AirDataKey,
  AirDataPoint,
  CalculatorState,
} from "./airdata";
import { defaultCalculatorState } from "./airdata";

export function dataNumber(key: AirDataKey, value: number) {
  const digits =
    key === "mach"
      ? 5
      : key === "massFlux"
        ? 6
        : key === "pressureAltitude" || key === "densityAltitude"
          ? 1
          : 2;
  return Number(value.toFixed(digits)).toString();
}
export function AirDataCalculator({
  state,
  units,
  onChange,
  onShow,
  aircraftName,
}: {
  state: CalculatorState;
  units: Units;
  onChange: (s: CalculatorState) => void;
  onShow: (point: AirDataPoint, tab: "envelope" | "icing") => void;
  aircraftName: string;
}) {
  const u = toolUnits(units);
  const result = useMemo(() => solveCalculator(state), [state]);
  const point = result.point;
  return (
    <section className="airdata-calculator" aria-labelledby="airdata-title">
      <div className="section-heading">
        <div>
          <h2 id="airdata-title">Air-Data Calculator</h2>
          <p className="muted">
            Edit any value to use it as an input. Clear known values to change
            the combination.
          </p>
        </div>
      </div>
      <AirDataInputs
        state={state}
        units={units}
        onChange={onChange}
        result={result}
      />
      {point && (
        <div className="airdata-secondary">
          <span>
            Static pressure{" "}
            <strong>
              {(point.pressurePa / u.pressure).toLocaleString(undefined, {
                maximumFractionDigits: 3,
              })}{" "}
              {u.pressureName}
            </strong>
          </span>
          <span>
            Density{" "}
            <strong>
              {(units === "metric"
                ? point.density
                : (point.density * U.ft ** 3) / U.lb
              ).toFixed(6)}{" "}
              {units === "metric" ? "kg/m³" : "lb/ft³"}
            </strong>
          </span>
          <span>
            Air mass flux · ρV{" "}
            <strong>
              {(["aviation", "metric"] as const)
                .map((mode) => {
                  const display = toolUnits(mode);
                  return (
                    display.convert("massFlux", point.massFlux).toFixed(3) +
                    " " +
                    display.fluxName
                  );
                })
                .join(" = ")}
            </strong>
          </span>
          <span>
            Atmosphere <strong>{state.assumeIsa ? "ISA" : "Non-ISA"}</strong>
          </span>
        </div>
      )}
      <div className="calculator-handoff">
        <div>
          <button
            className="button primary"
            disabled={!point}
            onClick={() => point && onShow(point, "envelope")}
          >
            Show in Envelope
          </button>
          <button
            className="button secondary"
            disabled={!point}
            onClick={() => point && onShow(point, "icing")}
          >
            Show in Icing
          </button>
        </div>
        <p className="muted">Aircraft: {aircraftName}</p>
      </div>
      <details className="card method-details">
        <summary>
          Calculation Basis <span>+</span>
        </summary>
        <p>
          Dry air, γ = 1.4, compressible pitot relations through Mach 3 and the
          ISA troposphere / lower stratosphere. Above Mach 1 the pitot
          calculation accounts for normal shock losses. SAT is static
          temperature. TAT uses the selected recovery factor. Freestream air
          mass flux is density times true airspeed, ρV. Multiply by flow area to
          obtain mass flow rate.
        </p>
        <p>
          Three independent conditions fix Mach, pressure and temperature; ISA
          supplies one condition. Dependent inputs, multiple solutions and
          conflicting entries remain unresolved rather than selecting a hidden
          default.
        </p>
      </details>
      <E6B point={point} units={units} />
    </section>
  );
}

function calculatorInputs(state: CalculatorState) {
  return Object.fromEntries(
    Object.entries(state.values)
      .filter(([, v]) => v !== undefined && v.trim() !== "")
      .map(([k, v]) => {
        const key = k as AirDataKey;
        return [
          key,
          toolUnits(state.inputUnits?.[key] ?? "aviation").canonical(
            key,
            Number(v),
          ),
        ];
      }),
  );
}
export function solveCalculator(state: CalculatorState) {
  return solveAirData(calculatorInputs(state), state.assumeIsa, state.recovery);
}

export function AirDataInputs({
  state,
  units,
  onChange,
  result,
  inline = false,
}: {
  state: CalculatorState;
  units: Units;
  onChange: (s: CalculatorState) => void;
  result: AirDataResult;
  inline?: boolean;
}) {
  const id = useId(),
    u = toolUnits(units),
    inputs = calculatorInputs(state),
    point = result.point;
  function toggleIsa(assumeIsa: boolean) {
    const values = { ...state.values };
    if (inline && assumeIsa) {
      delete values.sat;
      delete values.tat;
    }
    onChange({ ...state, assumeIsa, values });
  }
  function setValue(key: AirDataKey, value: string) {
    const next = { ...state.values };
    if (value === "") delete next[key];
    else next[key] = value;
    let assumeIsa = state.assumeIsa;
    if (inline && value !== "" && state.values[key] === undefined) {
      // A single edit on a solved point replaces the corresponding coordinate.
      // When building a new combination, retain every explicitly entered input.
      if (point) {
        const groups: AirDataKey[][] = [
          ["mach", "ktas", "kcas", "massFlux"],
          ["pressureAltitude", "densityAltitude"],
          ["sat", "tat"],
        ];
        for (const sibling of groups.find((group) => group.includes(key)) ?? [])
          if (sibling !== key) delete next[sibling];
      }
      if (key === "sat" || key === "tat") assumeIsa = false;
    }
    onChange({
      ...state,
      values: next,
      assumeIsa,
      inputUnits: { ...state.inputUnits, [key]: units },
    });
  }
  return (
    <>
      <div
        className={inline ? "calculator-controls" : "card calculator-controls"}
      >
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={state.assumeIsa}
            onChange={(e) => toggleIsa(e.target.checked)}
          />
          Assume ISA
        </label>
        <NumberField
          label="TAT recovery factor"
          value={state.recovery}
          onChange={(recovery) => onChange({ ...state, recovery })}
          min={0.01}
          max={1}
          step={0.01}
        />
        <button
          className="button small"
          onClick={() => onChange({ ...state, values: {} })}
        >
          Clear inputs
        </button>
        {!inline && (
          <button
            className="text-button"
            onClick={() =>
              onChange({
                ...defaultCalculatorState,
                values: { ...defaultCalculatorState.values },
              })
            }
          >
            Load example
          </button>
        )}
      </div>
      <div className={inline ? "airdata-grid" : "airdata-grid card"}>
        {airDataFields.map(u.field).map((field) => {
          const known =
            state.values[field.key] !== undefined &&
            state.values[field.key]!.trim() !== "";
          const value = known
            ? (state.inputUnits?.[field.key] ?? "aviation") === units
              ? state.values[field.key]!
              : dataNumber(field.key, u.convert(field.key, inputs[field.key]))
            : point
              ? dataNumber(field.key, u.convert(field.key, point[field.key]))
              : "";
          return (
            <div
              className={`field airdata-field field-${field.key} ${known ? "known-value" : "calculated-value"}`}
              key={field.key}
            >
              <div className="airdata-field-label">
                <label htmlFor={`${id}-${field.key}`}>{field.label}</label>
                <span className="airdata-field-kind">
                  {known ? "Input" : point ? "Calculated" : ""}
                </span>
                {known && (
                  <button
                    className="text-button"
                    aria-label={`Clear ${field.label} input`}
                    onClick={() => setValue(field.key, "")}
                  >
                    ×
                  </button>
                )}
              </div>
              <div className="input-unit">
                <input
                  id={`${id}-${field.key}`}
                  aria-label={
                    inline
                      ? "Inspect " +
                        (field.key === "pressureAltitude"
                          ? "pressure altitude"
                          : field.label)
                      : undefined
                  }
                  type="number"
                  step="any"
                  value={value}
                  onChange={(e) => setValue(field.key, e.target.value)}
                  data-testid={`airdata-${field.key}`}
                  data-value-kind={known ? "input" : "calculated"}
                />
                {field.unit && <span>{field.unit}</span>}
              </div>
            </div>
          );
        })}
      </div>
      {(!inline || (!point && Object.keys(state.values).length > 0)) && (
        <div
          className={`airdata-status ${point ? "solved" : "notice"}`}
          role="status"
          data-testid="airdata-status"
        >
          {result.message}
          {!point && result.status === "incomplete" && (
            <span>
              {" "}
              {state.assumeIsa
                ? "Try Mach + Pressure ALT."
                : "Try Mach + SAT + Pressure ALT."}
            </span>
          )}
        </div>
      )}
    </>
  );
}
