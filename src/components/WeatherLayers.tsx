import type { Scenario, Units, WeatherLayer } from "../core/types";
import { displayUnits } from "../core/displayUnits";
import { NumberField } from "./Fields";
import { U } from "../core/units";

export function WeatherLayers({
  s,
  units,
  weather,
}: {
  s: Scenario;
  units: Units;
  weather: (patch: Partial<Scenario["atmosphere"]>) => void;
}) {
  const u = displayUnits(units);
  const at = s.atmosphere,
    layers = at.layers ?? [];
  const last = layers.at(-1);
  const level = last?.altitudeM ?? at.fieldElevationM;
  const step = units === "metric" ? 1000 : 3000 * U.ft;
  const next = Math.min(11000, (Math.floor(level / step + 1e-8) + 1) * step);
  const edit = (i: number, patch: Partial<WeatherLayer>) =>
    weather({
      layers: layers.map((row, j) => (j === i ? { ...row, ...patch } : row)),
    });
  return (
    <details id="weather-aloft" className="input-details weather-levels">
      <summary>
        Weather Aloft {layers.length > 0 && `(${layers.length})`}
      </summary>
      <small>
        Levels interpolate from departure. Positive wind is a tailwind. Above
        the final level, wind holds and the lapse rate resumes.
      </small>
      {layers.map((row, i) => (
        <div className="weather-level" key={i}>
          <div className="auto-field-title">
            <strong>Level {i + 1}</strong>
            <button
              className="text-button"
              aria-label={`Remove weather level ${i + 1}`}
              onClick={() =>
                weather({ layers: layers.filter((_, j) => j !== i) })
              }
            >
              Remove
            </button>
          </div>
          <NumberField
            label={`Altitude ${i + 1}`}
            value={row.altitudeM / u.altitude}
            unit={u.altitudeName + " MSL"}
            step={100}
            onChange={(v) => edit(i, { altitudeM: v * u.altitude })}
          />
          <div className="form-grid two">
            <NumberField
              label={`Temperature ${i + 1}`}
              value={
                row.temperatureC * u.temperatureScale + u.temperatureOffset
              }
              unit={u.temperatureName}
              onChange={(v) =>
                edit(i, {
                  temperatureC: (v - u.temperatureOffset) / u.temperatureScale,
                })
              }
            />
            <NumberField
              label={`Wind ${i + 1}`}
              value={row.windMs / u.speed}
              unit={u.speedName}
              onChange={(v) => edit(i, { windMs: v * u.speed })}
            />
          </div>
        </div>
      ))}
      <button
        className="button small"
        disabled={layers.length >= 12 || !(next > level)}
        onClick={() =>
          weather({
            layers: [
              ...layers,
              {
                altitudeM: next,
                temperatureC:
                  (last?.temperatureC ?? at.surfaceTempC) -
                  (next - level) * at.lapseKPerM,
                windMs: last?.windMs ?? s.windMs,
              },
            ],
          })
        }
      >
        Add level
      </button>
    </details>
  );
}
