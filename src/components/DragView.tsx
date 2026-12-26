import { useState } from "react";
import { flapEffects } from "../core/flaps";
import { dragChange, targetDrag } from "../core/drag";
import type { Setup } from "../core/runway";
import type { analyze } from "../core/performance";
import type { Units, Scenario } from "../core/types";
import { U } from "../core/units";
import { displayUnits, fmt } from "./PerformanceView";
import { Metric, NumberField } from "./Fields";
const labels = ["Flap correction", "Fairings", "Cooling", "Other"];
export function DragView({
  job,
  r,
  units,
  set,
}: {
  job: Setup;
  r: NonNullable<ReturnType<typeof analyze>["result"]>;
  units: Units;
  set: (values: Partial<Scenario>) => void;
}) {
  const u = displayUnits(units);
  const [open, expand] = useState(false);
  const [counts, change] = useState(() => labels.map(() => 0));
  const [target, edit] = useState<number | null>(null);
  const { s, a } = job;
  const sum = counts.reduce((v, n) => v + n, 0);
  const patch = open ? dragChange(job, r, sum / 10000) : null;
  const speed = target ?? r.point?.speedMs ?? NaN;
  const solved = open ? targetDrag(job, r, speed) : null;
  const metric = units === "metric";
  function update(cd0Override: number | null) {
    set({ cd0Override });
    change(labels.map(() => 0));
  }
  return (
    <details
      className="card analysis-panel"
      open={open}
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>Configuration Drag</summary>
      {open && (
        <>
          <p className="muted">
            One count changes CD₀ by 0.0001. Enter signed changes relative to
            the active polar. Gear and flap position are already included.
          </p>
          <div className="plan-fields">
            {labels.map((label, i) => (
              <NumberField
                key={label}
                label={i === 0 ? label : label + " drag"}
                value={counts[i]}
                unit="counts"
                onChange={(n) =>
                  change(counts.map((c, j) => (i === j ? n : c)))
                }
              />
            ))}
          </div>
          <div className="inline-metrics">
            <Metric label="Active CD₀" value={fmt(r.model.cd0, 5)} />
            {flapEffects(s).drag > 0 && (
              <Metric
                label="Flap Contribution"
                value={fmt(flapEffects(s).drag, 5)}
              />
            )}
            {a.retractableGear && (
              <Metric
                label="Gear Contribution"
                value={fmt(s.gearDown ? s.gearDragDelta : 0, 5)}
              />
            )}
            <Metric
              label="Change in Drag Area"
              value={fmt(
                (sum * a.wingAreaM2) / 10000 / (metric ? 1 : U.ft ** 2),
                3,
              )}
              unit={metric ? "m²" : "ft²"}
            />
            <Metric
              label="Preview TAS"
              value={fmt(patch ? patch.point.speedMs / u.speed : null, 1)}
              unit={u.speedName}
            />
            <Metric
              label="TAS Change"
              value={fmt(
                patch && r.point
                  ? (patch.point.speedMs - r.point.speedMs) / u.speed
                  : null,
                1,
              )}
              unit={u.speedName}
            />
            <Metric label="Preview L/D Max" value={fmt(patch?.glide, 2)} />
          </div>
          {!patch && (
            <p className="notice">
              No supported cruise point with this drag change.
            </p>
          )}
          <div className="sweep-controls">
            <button
              className="button"
              disabled={!patch || !sum}
              onClick={() => patch && update(patch.cd0Override)}
            >
              Apply Drag Change
            </button>
            <button
              className="button"
              disabled={s.cd0Override === null && !counts.some((c) => c !== 0)}
              onClick={() => update(null)}
            >
              Restore Airframe Polar
            </button>
          </div>
          <h4>Drag for a Target Speed</h4>
          <div className="plan-fields">
            <NumberField
              label="Target TAS"
              value={speed / u.speed}
              unit={u.speedName}
              onChange={(n) => edit(n * u.speed)}
            />
            <Metric
              label="Required Change"
              value={fmt(solved ? solved.delta * 10000 : null, 2)}
              unit="counts"
            />
            <Metric
              label="Required CD₀"
              value={fmt(solved ? solved.delta + r.model.cd0 : null, 5)}
            />
          </div>
          {solved ? (
            <button
              className="button small"
              onClick={() => change([0, 0, 0, solved.delta * 10000])}
            >
              Use Target as Only Change
            </button>
          ) : (
            <p className="muted">
              Choose a fixed power schedule without manual overrides and a
              reachable cruise speed within the model limits.
            </p>
          )}
        </>
      )}
    </details>
  );
}
