import type { Scenario } from "../core/types";
import { safeNumericInput, U } from "../core/units";
import { CRUISE_ALTITUDE_MAX_M } from "../core/displayUnits";
import { useId } from "react";
import type { ReactNode } from "react";

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div className="field">
      <div className="field-title">{label}</div>
      {children}
      {hint && <small>{hint}</small>}
    </div>
  );
}
export function NumberField({
  label,
  value,
  onChange,
  unit,
  step = "any",
  min,
  max,
  hint,
  disabled = false,
  automatic,
  onAuto,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  unit?: string;
  step?: number | "any";
  min?: number;
  max?: number;
  hint?: string;
  disabled?: boolean;
  automatic?: boolean;
  onAuto?: () => void;
}) {
  const id = useId();
  return (
    <div className="field">
      {onAuto ? (
        <div className="field-title auto-field-title">
          <label htmlFor={id}>{label}</label>
          <button
            type="button"
            className="text-button"
            disabled={automatic}
            onClick={onAuto}
            aria-label={"Auto " + label}
          >
            {automatic ? "Auto" : "Use auto"}
          </button>
        </div>
      ) : (
        <label htmlFor={id}>{label}</label>
      )}
      <div className="input-unit">
        <input
          id={id}
          type="number"
          value={
            Number.isFinite(value)
              ? Number(value.toFixed(automatic ? 2 : 5))
              : ""
          }
          onChange={(e) => {
            const n = e.currentTarget.valueAsNumber;
            onChange(safeNumericInput(n) ? n : NaN);
          }}
          step={step}
          min={min}
          max={max}
          disabled={disabled}
          aria-describedby={hint ? id + "-hint" : undefined}
        />
        {unit && <span>{unit}</span>}
      </div>
      {hint && <small id={id + "-hint"}>{hint}</small>}
    </div>
  );
}
export function Metric({
  label,
  value,
  unit,
  detail,
}: {
  label: string;
  value: string;
  unit?: string;
  detail?: string;
}) {
  return (
    <div className="metric">
      <div className="eyebrow">{label}</div>
      <div className="metric-value">
        {value}
        <span>{unit}</span>
      </div>
      {detail && <div className="metric-detail">{detail}</div>}
    </div>
  );
}

export function CruiseAltitudeSlider({
  s,
  set,
  unit,
  unitName,
}: {
  s: Scenario;
  set: (patch: Partial<Scenario>) => void;
  unit: number;
  unitName: string;
}) {
  const altitude = Number.isFinite(s.altitudeM) ? s.altitudeM : 0;
  const departure = s.atmosphere.fieldElevationM;
  const min = Number.isFinite(departure) ? Math.max(0, departure) : 0;
  // A whole-metre step makes the exact 9,144 m endpoint reachable.
  const step = unit === U.ft ? 100 : 1;
  return (
    <input
      id="altitude-slider"
      className="range"
      aria-label="Cruise altitude slider"
      aria-valuetext={Math.round(altitude / unit) + " " + unitName + " MSL"}
      type="range"
      min={Math.ceil(min / unit / step) * step}
      max={CRUISE_ALTITUDE_MAX_M / unit}
      step={step}
      value={altitude / unit}
      onChange={(e) => set({ altitudeM: Number(e.target.value) * unit })}
    />
  );
}
