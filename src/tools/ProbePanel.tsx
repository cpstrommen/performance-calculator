import { useState } from "react";
import type { Units } from "../core/types";
import { Field, NumberField } from "../components/Fields";
import { fluxUnit } from "./airdata";
import type { AirDataPoint } from "./airdata";
import { probeAltitudeClass } from "./icing";
import { toolUnits } from "./toolUnits";
import {
  classes,
  caseNames,
  altitudeRequired,
  probeRun,
  readProbeLibrary,
} from "./probeCases";
import type { ProbeLibrary, ProbeCase } from "./probeCases";

const fmt = (n: number, digits = 2) => Number(n.toFixed(digits));
const range = (pair: [number, number]) =>
  pair[0] === pair[1] ? pair[0] : pair.join("–");
type Props = {
  units: Units;
  library: ProbeLibrary | null;
  onLoad: (data: ProbeLibrary | null) => void;
  cruiseFt: number;
  onPlot: (point: AirDataPoint) => void;
};
export function ProbePanel({
  units,
  library,
  onLoad,
  cruiseFt,
  onPlot,
}: Props) {
  const u = toolUnits(units);
  const [override, setH] = useState<number | null>(null);
  const h = override ?? cruiseFt;
  const [choice, setChoice] = useState("");
  const [combined, setCombined] = useState(false);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const suggestion = probeAltitudeClass(h);
  const group = choice || suggestion;
  const rows = library?.cases.filter((c) => c.group === group) ?? [];
  const row = rows.find((c) => c.name === selected) ?? rows[0];
  const [factors, setFactors] = useState<Record<string, number>>({});
  const phase =
    row?.kind === "cycle" || row?.kind === "deice" ? "liquid" : row?.kind;
  return (
    <div className="card probe-panel" data-testid="probe-reference">
      <div className="card-heading">
        <div>
          <h3>AS5562 Probe Reference</h3>
          <p>
            Electrically heated pitot and pitot-static probes · qualification
            planning only
          </p>
        </div>
        {library && (
          <button
            className="text-button"
            onClick={() => {
              onLoad(null);
              setFactors({});
              setSelected("");
            }}
          >
            Unload cases
          </button>
        )}
      </div>
      <div className="icing-inputs">
        <NumberField
          label="Application cruise altitude"
          unit={u.altitudeName}
          value={h * u.height}
          onChange={(v) => setH(v / u.height)}
          min={0}
        />
        <Field label="Probe class">
          <select
            aria-label="Probe class"
            value={choice}
            onChange={(e) => {
              setChoice(e.target.value);
              setSelected("");
            }}
          >
            <option value="">Cruise band {suggestion ?? "—"}</option>
            {classes.map((g) => (
              <option key={g} value={g}>
                {g === "R" ? "R · rotorcraft" : "Class " + g}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Probe type">
          <select
            aria-label="Probe type"
            value={combined ? "combined" : "pitot"}
            onChange={(e) => setCombined(e.target.value === "combined")}
          >
            <option value="pitot">Type I · pitot</option>
            <option value="combined">Type II · pitot-static</option>
          </select>
        </Field>
        {library ? (
          row && (
            <Field label="Reference case">
              <select
                aria-label="Reference case"
                value={row.name}
                onChange={(e) => setSelected(e.target.value)}
              >
                {rows.map((r) => (
                  <option value={r.name} key={r.name}>
                    {r.name} · {caseNames[r.kind]}
                  </option>
                ))}
              </select>
            </Field>
          )
        ) : (
          <div className="field">
            <label htmlFor="probe-file">Local reference cases</label>
            <input
              id="probe-file"
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (!file) return;
                try {
                  if (file.size > 1024 * 1024) throw new Error();
                  const data = readProbeLibrary(await file.text());
                  onLoad(data);
                  setError("");
                } catch {
                  setError("Choose an AERFEC probe case JSON file under 1 MB.");
                }
              }}
            />
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {!suggestion && <p className="notice">Enter a valid cruise altitude.</p>}
      {group === "2" && (
        <p className="notice">
          Choose 2a or 2b based on the installation and function. Critical
          applications use 2b.
        </p>
      )}
      {choice &&
        choice !== "R" &&
        suggestion &&
        Number(choice[0]) < Number(suggestion) && (
          <p className="notice">
            Selected class is below the cruise altitude band. Check application
            coverage.
          </p>
        )}
      {!library && (
        <p className="muted">
          Cruise altitude starts at the profile setting. Confirm class against
          the installation. Open a licensed case file locally to compare
          reference and tunnel conditions. The file stays in browser memory
          until unloaded or refreshed.
        </p>
      )}
      {library && !row && group && group !== "2" && (
        <p className="notice">No cases for this class in the loaded file.</p>
      )}
      {row && library && (
        <Run
          key={row.group + row.name}
          units={units}
          c={row}
          library={library}
          combined={combined}
          onPlot={onPlot}
          factor={factors[phase] ?? NaN}
          setFactor={(value) => setFactors({ ...factors, [phase]: value })}
        />
      )}
    </div>
  );
}

function Run({
  c,
  combined,
  library,
  units,
  onPlot,
  factor,
  setFactor,
}: {
  c: ProbeCase;
  combined: boolean;
  library: ProbeLibrary;
  units: Units;
  onPlot: Props["onPlot"];
  factor: number;
  setFactor: (n: number) => void;
}) {
  const u = toolUnits(units);
  const [mode, setMode] = useState("ref");
  const [rainFt, setRainFt] = useState(0),
    [rainSat, setRainSat] = useState(5);
  const [tas, setTas] = useState(c.kind === "rain" ? NaN : c.ktas),
    [sat, setSat] = useState(c.kind === "rain" ? NaN : c.sat);
  const [testFt, setTestFt] = useState(c.kind === "rain" ? NaN : c.altitudeFt);
  const [particle, setParticle] = useState(
    c.mmd ? (c.mmd[0] + c.mmd[1]) / 2 : (c.mvd?.[0] ?? NaN),
  );
  const size = c.mmd ?? c.mvd;
  const isRain = c.kind === "rain";
  const locked = altitudeRequired(c);
  const constraint =
    mode === "speed"
      ? { ktas: tas }
      : mode === "temperature"
        ? { sat }
        : undefined;
  const hasFactor = Number.isFinite(factor) && factor > 0;
  const temperature = (value: number) =>
    fmt(u.convert("sat", value)) + " " + u.temperatureName;
  let run, error;
  try {
    run = probeRun(
      c,
      library.review,
      hasFactor ? factor : 1,
      rainFt,
      rainSat,
      constraint,
      isRain ? undefined : testFt,
    );
  } catch (e) {
    error = (e as Error).message;
  }
  const referenceAngles = combined ? c.combined : c.pitot;
  const sizeWarning = size && !(particle >= size[0] && particle <= size[1]);
  return (
    <>
      <div className="envelope-summary">
        <span>
          Class <strong>{c.group}</strong>
        </span>
        <span>
          Reference AOA <strong>{referenceAngles.join("°, ")}°</strong>
        </span>
        {c.mvd && (
          <span>
            Liquid MVD <strong>{range(c.mvd)} μm</strong>
          </span>
        )}
        {c.mmd && (
          <span>
            Ice MMD <strong>{range(c.mmd)} μm</strong>
          </span>
        )}
        {isRain ? (
          <span>
            Rain limits{" "}
            <strong>
              below {fmt(c.altitudeBelow * u.height)} {u.altitudeName} and{" "}
              {temperature(c.satBelow)}
            </strong>
          </span>
        ) : (
          <span>
            Listed Mach <strong>{c.mach.toFixed(2)}</strong>
          </span>
        )}
      </div>
      {c.kind === "deice" && (
        <p className="muted">
          Altitude uses the corresponding liquid case as a starting point.
          Follow the event sequence in §5.1 for deicing.
        </p>
      )}
      <div className="icing-inputs">
        <NumberField
          label="Case concentration factor"
          value={factor}
          min={0}
          onChange={setFactor}
          hint={
            "For " +
            (c.kind === "cycle" || c.kind === "deice"
              ? "supercooled liquid"
              : caseNames[c.kind].toLowerCase()) +
            " cases"
          }
        />
        {size && size[0] !== size[1] && (
          <NumberField
            label={c.mmd ? "Selected ice MMD" : "Selected liquid MVD"}
            unit="μm"
            value={particle}
            onChange={setParticle}
          />
        )}
        {isRain ? (
          <>
            <NumberField
              label="Rain altitude"
              unit={u.altitudeName}
              value={rainFt * u.height}
              onChange={(n) => setRainFt(n / u.height)}
            />
            <NumberField
              label="Rain SAT"
              unit={u.temperatureName}
              value={u.convert("sat", rainSat)}
              onChange={(n) => setRainSat(u.canonical("sat", n))}
            />
          </>
        ) : (
          <>
            <NumberField
              label="Tunnel pressure altitude"
              value={testFt * u.height}
              unit={u.altitudeName}
              disabled={locked}
              onChange={(v) => setTestFt(v / u.height)}
            />
            <Field label="Tunnel constraint">
              <select
                aria-label="Tunnel constraint"
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                <option value="ref">Reference speed and SAT</option>
                <option value="speed">Set true airspeed</option>
                <option value="temperature">Set static temperature</option>
              </select>
            </Field>
            {mode === "speed" && (
              <NumberField
                label="Tunnel TAS"
                value={tas * u.speedFactor}
                unit={u.speedName}
                onChange={(n) => setTas(n / u.speedFactor)}
              />
            )}
            {mode === "temperature" && (
              <NumberField
                label="Tunnel SAT"
                value={u.convert("sat", sat)}
                unit={u.temperatureName}
                onChange={(n) => setSat(u.canonical("sat", n))}
              />
            )}
          </>
        )}
      </div>
      {locked && (
        <p className="muted">
          This ice-crystal case requires the specified altitude.
        </p>
      )}
      {c.group === "R" && !isRain && c.kind !== "deice" && (
        <p className="muted">
          Confirm heater symmetry before omitting negative angles.
        </p>
      )}
      {sizeWarning && (
        <p role="alert" className="notice">
          Particle size is outside the reference range. Check the applicable
          collection-efficiency exception and document any deviation.
        </p>
      )}
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {run && (
        <>
          {run.review && (
            <p role="alert" className="notice">
              Re-evaluate scaling under §3.3.4 before using this test point.
            </p>
          )}
          <div className="table-scroll">
            <table data-testid="probe-comparison">
              <thead>
                <tr>
                  <th>Condition</th>
                  <th>Altitude ({u.altitudeName})</th>
                  <th>Mach</th>
                  <th>CAS ({u.speedName})</th>
                  <th>TAS ({u.speedName})</th>
                  <th>SAT ({u.temperatureName})</th>
                  <th>Ideal TAT ({u.temperatureName})</th>
                </tr>
              </thead>
              <tbody>
                {[run.ref, run.test].map((p, i) => (
                  <tr key={i}>
                    <td>{i ? "Tunnel" : "Reference"}</td>
                    <td>{fmt(p.pressureAltitude * u.height)}</td>
                    <td>{fmt(p.mach, 4)}</td>
                    <td>{fmt(p.kcas * u.speedFactor)}</td>
                    <td>{fmt(p.ktas * u.speedFactor)}</td>
                    <td>{fmt(u.convert("sat", p.sat))}</td>
                    <td>{fmt(u.convert("tat", p.tat))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="view-actions">
            <button className="button small" onClick={() => onPlot(run.ref)}>
              Plot reference
            </button>
            {!isRain && (
              <button className="button small" onClick={() => onPlot(run.test)}>
                Plot tunnel point
              </button>
            )}
          </div>
          <p className="muted">
            Water contents in g/m³. Speeds use {isRain ? "calibrated" : "true"}{" "}
            airspeed as the reference.{" "}
            {hasFactor
              ? ""
              : "Enter the installation factor for local water content and flux."}
          </p>
          <div className="table-scroll">
            <table data-testid="probe-stages">
              <thead>
                <tr>
                  <th>Stage</th>
                  <th>Duration (s)</th>
                  <th>Reference LWC / IWC</th>
                  <th>Scaled LWC / IWC</th>
                  <th>Local LWC / IWC</th>
                  <th>Local flux ({u.fluxName})</th>
                </tr>
              </thead>
              <tbody>
                {run.stages.map((x, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{x.seconds ?? "Event-based"}</td>
                    <td>
                      {fmt(x.lwc, 3)} / {fmt(x.iwc, 3)}
                    </td>
                    <td>
                      {fmt(x.scaledLwc, 3)} / {fmt(x.scaledIwc, 3)}
                    </td>
                    <td>
                      {hasFactor
                        ? fmt(x.localLwc, 3) + " / " + fmt(x.localIwc, 3)
                        : "—"}
                    </td>
                    <td>
                      {hasFactor
                        ? fmt((x.flux * u.fluxScale) / fluxUnit, 6)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Use the applicable test procedure for installation, timing,
            calibration and pressure acceptance. This comparison does not
            determine qualification.
          </p>
        </>
      )}
    </>
  );
}
