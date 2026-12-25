import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  aircraft,
  decodeScenario,
  defaultScenario,
  engines,
  saveEnvelope,
} from "./data";
import type { SavedScenario } from "./data";
import type { Scenario, Units } from "./core/types";
import { propellers, propDefaults, rankedPropellers } from "./core/propeller";
import {
  engineCategories,
  engineScenario,
  propellerSolutions,
} from "./core/selection";
import {
  analyze,
  validateScenario,
  hasMixtureControl,
  piston,
} from "./core/performance";
import { U } from "./core/units";
import { Field, NumberField } from "./components/Fields";
import {
  displayUnits,
  fmt,
  PerformanceView,
  MissionView,
} from "./components/PerformanceView";
import { PropulsionView } from "./components/PropulsionView";
import { EngineSwap, WeightView } from "./components/WeightView";
import { DataLibrary } from "./components/DataLibrary";
import { planTrip, tripDefaults } from "./core/mission";
import type { FlightToolsHandle } from "./tools/FlightTools";
import { FlightTools } from "./tools/FlightTools";

const STORAGE = "aerfec.scenario.v2",
  PINNED = "aerfec.comparisons.v2";
const viewTabs = [
  ["envelope", "Envelope"],
  ["icing", "Icing"],
  ["propulsion", "Propulsion"],
  ["performance", "Performance"],
  ["mission", "Climb & Trip"],
  ["loading", "Weight & Balance"],
  ["calculator", "Calculator"],
] as const;
type Tab = (typeof viewTabs)[number][0] | "data";
function initialScenario() {
  try {
    const stored =
      localStorage.getItem(STORAGE) ||
      localStorage.getItem("aero-performance.scenario.v1");
    if (stored)
      return { saved: decodeScenario(JSON.parse(stored)), message: "" };
  } catch {
    return {
      saved: saveEnvelope(defaultScenario(aircraft[0]), "Cruise exploration"),
      message:
        "The saved scenario could not be read. A reference example has been loaded.",
    };
  }
  return {
    saved: saveEnvelope(defaultScenario(aircraft[0]), "Cruise exploration"),
    message: "",
  };
}
function initialPins() {
  try {
    return (
      JSON.parse(
        localStorage.getItem(PINNED) ||
          localStorage.getItem("aero-performance.comparisons.v1") ||
          "[]",
      ) as unknown[]
    )
      .slice(0, 3)
      .map(decodeScenario);
  } catch {
    return [];
  }
}
function tabFromHash(): Tab {
  const hash = location.hash.slice(1);
  return hash === "data"
    ? hash
    : (viewTabs.find(([id]) => id === hash)?.[0] ?? "performance");
}

export default function App() {
  const [initial] = useState(initialScenario),
    [inputs, setScenario] = useState(initial.saved.scenario),
    [name, setName] = useState(initial.saved.name);
  const [tab, setTab] = useState<Tab>(tabFromHash),
    [units, setUnits] = useState<Units>(() => {
      try {
        const value = localStorage.getItem("aerfec.units.v1");
        return value === "imperial" || value === "metric" ? value : "aviation";
      } catch {
        return "aviation";
      }
    });
  const isToolTab = ["envelope", "icing", "calculator"].includes(tab);
  const scenarioTab = [
    "propulsion",
    "performance",
    "mission",
    "loading",
  ].includes(tab);
  const [revision, resetInstallation] = useState(0);
  const [themePreference, setThemePreference] = useState<
    "light" | "dark" | null
  >(() => {
    try {
      const value = localStorage.getItem("aerfec.theme-preference.v1");
      return value === "light" || value === "dark" ? value : null;
    } catch {
      return null;
    }
  });
  const [systemTheme, setSystemTheme] = useState<"light" | "dark">(() =>
    window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light",
  );
  const theme = themePreference ?? systemTheme;
  useEffect(() => {
    const preference = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemTheme(preference.matches ? "dark" : "light");
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "light" ? "#ffffff" : "#1f1f1f");
    // Store only an explicit choice so the default keeps following the system.
    if (themePreference === null) return;
    try {
      localStorage.setItem("aerfec.theme-preference.v1", themePreference);
    } catch {
      /* Theme switching remains usable without storage. */
    }
  }, [theme, themePreference]);
  useEffect(() => {
    try {
      localStorage.setItem("aerfec.units.v1", units);
    } catch {
      /* Display units remain usable without storage. */
    }
  }, [units]);
  const [message, setMessage] = useState(initial.message),
    [saveStatus, setSaveStatus] = useState("Saved on this device");
  const [pins, setPins] = useState<SavedScenario[]>(initialPins),
    [engineSearch, setEngineSearch] = useState(""),
    [aircraftSearch, setAircraftSearch] = useState("");
  const toolsRef = useRef<FlightToolsHandle>(null);
  const activeView = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = activeView.current;
    const strip = button?.parentElement;
    if (strip && strip.scrollWidth > strip.clientWidth)
      button?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [scenarioOpen, setScenarioOpen] = useState(
    () => window.matchMedia("(min-width: 1000px)").matches,
  );
  const a = aircraft.find((x) => x.id === inputs.aircraftId)!,
    engine = engines.find((x) => x.id === inputs.engineId)!,
    stock = engines.find((x) => x.id === a.engineId)!;
  const s = useMemo(
    () => tripDefaults(a, stock, engine, inputs),
    [a, stock, engine, inputs],
  );
  const controls = s.objective === "controls";
  const optimizing = s.objective === "optimized" && s.propControl !== "fixed";
  const u = displayUnits(units),
    analysis = useMemo(
      () => analyze(a, stock, engine, s),
      [a, stock, engine, s],
    );
  const needsTrip = tab === "mission" || tab === "loading";
  const trip = useMemo(
    () => (needsTrip ? planTrip(a, stock, engine, s) : null),
    [needsTrip, a, stock, engine, s],
  );
  const set = (patch: Partial<Scenario>) =>
    setScenario((current) => ({ ...current, ...patch }));
  const weather = (patch: Partial<Scenario["atmosphere"]>) =>
    setScenario((current) => ({
      ...current,
      atmosphere: { ...current.atmosphere, ...patch },
    }));
  useEffect(() => {
    const listener = () => setTab(tabFromHash());
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, []);
  useEffect(() => {
    if (validateScenario(a, s).length || !name.trim()) {
      setSaveStatus("Complete inputs to save");
      return;
    }
    setSaveStatus("Saving…");
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          STORAGE,
          JSON.stringify(decodeScenario(saveEnvelope(s, name))),
        );
        setSaveStatus("Saved on this device");
      } catch {
        setSaveStatus("Local saving unavailable");
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [s, name, a]);
  useEffect(() => {
    try {
      localStorage.setItem(PINNED, JSON.stringify(pins));
    } catch {
      /* Reference calculations still work without storage. */
    }
  }, [pins]);
  function navigate(next: Tab) {
    location.hash = next;
    setTab(next);
  }
  function changeAircraft(id: string) {
    const chosen = aircraft.find((x) => x.id === id)!;
    setScenario(defaultScenario(chosen));
    setEngineSearch("");
    setName(chosen.name + " exploration");
    setMessage("");
  }
  function exportScenario() {
    try {
      const value = decodeScenario(saveEnvelope(s, name));
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(value, null, 2)], {
          type: "application/json",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `aerfec-${a.id}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  async function importScenario(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > 1024 * 1024)
        throw new Error("Scenario files must be smaller than 1 MB.");
      const saved = decodeScenario(JSON.parse(await file.text()));
      setScenario(saved.scenario);
      resetInstallation((n) => n + 1);
      setName(saved.name);
      setEngineSearch("");
      setMessage("Scenario imported with its inputs and model version.");
    } catch (e) {
      setMessage(`Import failed: ${(e as Error).message}`);
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  const solutions = useMemo(
    () => propellerSolutions(a, stock, engine, s),
    [a, stock, engine, s],
  );
  const propChoices = solutions.map((row) => row.propeller);
  function changeEngine(id: string) {
    setScenario(
      engineScenario(
        a,
        stock,
        engines.find((e) => e.id === id)!,
        s,
      ),
    );
  }
  const filteredEngines = engines.filter(
    (e) =>
      e.name.toLowerCase().includes(engineSearch.toLowerCase()) ||
      e.id === s.engineId,
  );
  return (
    <div className={"app-shell" + (isToolTab ? " tools-open" : "")}>
      <a className="skip-link" href="#workspace">
        Skip to calculator
      </a>
      <header className="site-header">
        <a
          className="brand"
          href="#performance"
          onClick={() => navigate("performance")}
          aria-label="AERFEC home"
        >
          <img
            src={`${import.meta.env.BASE_URL}aerfec.png`}
            alt="AERFEC — Aircraft Efficiency, Range, and Flight Envelope Calculator"
            width="162"
            height="54"
          />
          <span className="brand-subtitle">
            Aircraft Efficiency, Range, and Flight Envelope Calculator
          </span>
        </a>
        <div className="page-intro">
          <h1>AERFEC</h1>
          <div className="unit-switch" role="group" aria-label="Display units">
            <button
              aria-pressed={units === "aviation"}
              onClick={() => setUnits("aviation")}
            >
              Aviation
            </button>
            <button
              aria-pressed={units === "imperial"}
              onClick={() => setUnits("imperial")}
            >
              Imperial
            </button>
            <button
              aria-pressed={units === "metric"}
              onClick={() => setUnits("metric")}
            >
              Metric
            </button>
          </div>
        </div>
        <div className="header-actions">
          {!isToolTab && (
            <>
              <button
                className="button ghost"
                onClick={() => fileInput.current?.click()}
              >
                Import
              </button>
              <button
                className="button secondary"
                onClick={exportScenario}
                disabled={analysis.errors.length > 0}
              >
                Export scenario <span aria-hidden="true">↗</span>
              </button>
            </>
          )}
          <div className="header-icons">
            <button
              type="button"
              className="button icon-button theme-toggle"
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              onClick={() =>
                setThemePreference(theme === "dark" ? "light" : "dark")
              }
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {theme === "dark" ? (
                  <>
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                  </>
                ) : (
                  <path d="M20.9 13.1A9 9 0 0 1 10.9 3.1a9 9 0 1 0 10 10Z" />
                )}
              </svg>
            </button>
            <a
              className="button icon-button github-link"
              href="https://github.com/cpstrommen/performance-calculator"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="AERFEC on GitHub (opens in a new tab)"
              title="View AERFEC on GitHub"
            >
              <span className="github-mark" aria-hidden="true" />
            </a>
          </div>
          <input
            type="file"
            ref={fileInput}
            accept="application/json,.json"
            onChange={(e) => void importScenario(e.target.files?.[0])}
            hidden
            aria-label="Import scenario JSON"
          />
        </div>
      </header>
      <nav className="main-tabs" aria-label="Calculator views">
        <div className="view-tabs">
          {viewTabs.map(([id, title]) => (
            <button
              key={id}
              ref={tab === id ? activeView : undefined}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              {title}
            </button>
          ))}
        </div>
        <button
          aria-current={tab === "data" ? "page" : undefined}
          onClick={() => navigate("data")}
        >
          Datasets
        </button>
      </nav>
      {message && !isToolTab && (
        <div className="message-bar" role="status">
          <span>{message}</span>
          <button aria-label="Dismiss message" onClick={() => setMessage("")}>
            ×
          </button>
        </div>
      )}
      <div
        className={"workspace " + (!scenarioTab ? "library-workspace" : "")}
        id="workspace"
      >
        {scenarioTab && (
          <aside className="sidebar">
            <details
              className="scenario-shell"
              open={scenarioOpen}
              onToggle={(e) => setScenarioOpen(e.currentTarget.open)}
            >
              <summary>
                <span>Scenario · {a.name}</span>
                <span>{scenarioOpen ? "−" : "+"}</span>
              </summary>
              <div className="scenario-panel">
                <div className="scenario-title">
                  <span className="eyebrow">Your Scenario</span>
                  <span className="autosave">
                    <i />
                    {saveStatus}
                  </span>
                </div>
                <input
                  className="scenario-name"
                  aria-label="Scenario name"
                  value={name}
                  maxLength={120}
                  onChange={(e) => setName(e.target.value)}
                />
                <section className="input-section">
                  <div className="input-section-heading">
                    <span>01</span>
                    <h3>Aircraft & Powerplant</h3>
                  </div>
                  <Field label="Reference aircraft">
                    <input
                      type="search"
                      className="engine-search"
                      aria-label="Search aircraft choices"
                      placeholder="Filter aircraft…"
                      value={aircraftSearch}
                      onChange={(e) => setAircraftSearch(e.target.value)}
                    />
                    <select
                      aria-label="Reference aircraft"
                      value={a.id}
                      onChange={(e) => changeAircraft(e.target.value)}
                    >
                      {[...new Set(aircraft.map((x) => x.family))]
                        .sort((a, b) =>
                          a.localeCompare(b, "en", { sensitivity: "base" }),
                        )
                        .map((f) => (
                          <optgroup key={f} label={f}>
                            {aircraft
                              .filter(
                                (x) =>
                                  x.family === f &&
                                  (x.id === a.id ||
                                    `${x.name} ${x.family}`
                                      .toLowerCase()
                                      .includes(aircraftSearch.toLowerCase())),
                              )
                              .map((x) => (
                                <option key={x.id} value={x.id}>
                                  {x.name}
                                </option>
                              ))}
                          </optgroup>
                        ))}
                    </select>
                  </Field>
                  <Field label="Engine">
                    <input
                      type="search"
                      className="engine-search"
                      aria-label="Search engine choices"
                      placeholder="Filter engine choices…"
                      value={engineSearch}
                      onChange={(e) => setEngineSearch(e.target.value)}
                    />
                    <select
                      aria-label="Engine"
                      value={engine.id}
                      onChange={(e) => changeEngine(e.target.value)}
                    >
                      {engineCategories.map((category) => {
                        const choices = filteredEngines.filter(
                          (e) => e.category === category,
                        );
                        return choices.length > 0 ? (
                          <optgroup key={category} label={category}>
                            {choices.map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.name}
                              </option>
                            ))}
                          </optgroup>
                        ) : null;
                      })}
                    </select>
                    {(a.engineCount ?? 1) > 1 && (
                      <small>
                        Engine ratings and controls are per engine. Performance
                        power and fuel flow are aircraft totals.
                      </small>
                    )}
                  </Field>
                  {engine.kind !== "jet" && (
                    <>
                      <Field label="Propeller">
                        <select
                          aria-label="Propeller"
                          value={s.propellerId}
                          onChange={(event) =>
                            set(
                              propDefaults(
                                propellers.find(
                                  (p) => p.id === event.target.value,
                                )!,
                                engine,
                              ),
                            )
                          }
                        >
                          {!propChoices.some((p) => p.id === s.propellerId) && (
                            <option value={s.propellerId} disabled>
                              {
                                propellers.find((p) => p.id === s.propellerId)
                                  ?.name
                              }{" "}
                              · adjust conditions
                            </option>
                          )}
                          {propChoices.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Propeller control">
                        <select
                          aria-label="Propeller control"
                          value={controls ? "constant-speed" : s.propControl}
                          disabled={controls}
                          onChange={(event) =>
                            set({
                              propControl: event.target
                                .value as Scenario["propControl"],
                            })
                          }
                        >
                          <option value="fixed">Fixed pitch</option>
                          <option value="ground-adjustable">
                            Ground adjustable
                          </option>
                          <option value="constant-speed">Constant speed</option>
                          <option value="variable-pitch">Variable pitch</option>
                        </select>
                      </Field>
                      <div className="form-grid two">
                        <NumberField
                          label="Propeller diameter"
                          value={s.propDiameterM / u.diameter}
                          onChange={(n) =>
                            set({
                              propDiameterM: n * u.diameter,
                            })
                          }
                          unit={u.diameterName}
                        />
                        {controls || optimizing ? (
                          <div className="field">
                            <div className="field-title">Cruise propeller</div>
                            <span>
                              {controls ? "RPM governed" : "Best thrust"}
                            </span>
                          </div>
                        ) : s.propControl === "constant-speed" ? (
                          <NumberField
                            label="Governor RPM"
                            value={s.propRPM}
                            onChange={(n) => set({ propRPM: n })}
                            unit="rpm"
                          />
                        ) : (
                          <NumberField
                            label="Blade pitch at 75% radius"
                            value={s.propPitchDeg}
                            onChange={(n) => set({ propPitchDeg: n })}
                            unit="deg"
                          />
                        )}
                      </div>
                      <details className="input-details">
                        <summary>Pitch Stops & Drive</summary>
                        {(controls ||
                          optimizing ||
                          s.propControl === "constant-speed") && (
                          <div className="form-grid two">
                            <NumberField
                              label="Fine pitch stop"
                              value={s.propMinPitchDeg}
                              onChange={(n) => set({ propMinPitchDeg: n })}
                              unit="deg"
                            />
                            <NumberField
                              label="Coarse pitch stop"
                              value={s.propMaxPitchDeg}
                              onChange={(n) => set({ propMaxPitchDeg: n })}
                              unit="deg"
                            />
                          </div>
                        )}
                        <NumberField
                          label={
                            engine.kind === "turboprop"
                              ? "Output shaft RPM limit (Np)"
                              : "Engine RPM limit"
                          }
                          value={s.engineMaxRPM}
                          onChange={(n) => set({ engineMaxRPM: n })}
                          unit="rpm"
                        />
                        <NumberField
                          label="Drive reduction ratio"
                          value={s.reductionRatio}
                          onChange={(n) => set({ reductionRatio: n })}
                          unit=":1"
                        />
                      </details>
                    </>
                  )}
                </section>
                <section className="input-section">
                  <div className="input-section-heading">
                    <span>02</span>
                    <h3>Atmosphere</h3>
                    <button
                      className="text-button"
                      onClick={() =>
                        weather({
                          surfaceTempC:
                            15 - 0.0065 * s.atmosphere.fieldElevationM,
                          qnhPa: 101325,
                          lapseKPerM: 0.0065,
                          dewPointC: null,
                        })
                      }
                    >
                      ISA preset
                    </button>
                  </div>
                  <NumberField
                    label="Cruise altitude"
                    value={s.altitudeM / u.altitude}
                    onChange={(n) => set({ altitudeM: n * u.altitude })}
                    unit={`${u.altitudeName} MSL`}
                  />
                  <input
                    className="range"
                    aria-label="Cruise altitude slider"
                    type="range"
                    min={Math.max(0, s.atmosphere.fieldElevationM / U.ft)}
                    max={25000}
                    step={500}
                    value={
                      Number.isFinite(s.altitudeM) ? s.altitudeM / U.ft : 0
                    }
                    onChange={(e) =>
                      set({ altitudeM: Number(e.target.value) * U.ft })
                    }
                  />
                  <div className="form-grid two">
                    <NumberField
                      label="Surface temperature"
                      value={
                        s.atmosphere.surfaceTempC * u.temperatureScale +
                        u.temperatureOffset
                      }
                      onChange={(n) =>
                        weather({
                          surfaceTempC:
                            (n - u.temperatureOffset) / u.temperatureScale,
                        })
                      }
                      unit={u.temperatureName}
                    />
                    <NumberField
                      label="Altimeter setting"
                      value={s.atmosphere.qnhPa / u.pressure}
                      onChange={(n) =>
                        weather({
                          qnhPa: n * u.pressure,
                        })
                      }
                      unit={u.pressureName}
                    />
                  </div>
                  <details className="input-details">
                    <summary>Elevation, Humidity & Wind</summary>
                    <NumberField
                      label="Departure elevation"
                      value={s.atmosphere.fieldElevationM / u.altitude}
                      onChange={(n) =>
                        weather({ fieldElevationM: n * u.altitude })
                      }
                      unit={u.altitudeName}
                    />
                    <NumberField
                      label="Dew point (optional)"
                      value={
                        s.atmosphere.dewPointC === null
                          ? NaN
                          : s.atmosphere.dewPointC * u.temperatureScale +
                            u.temperatureOffset
                      }
                      onChange={(n) =>
                        weather({
                          dewPointC: Number.isFinite(n)
                            ? (n - u.temperatureOffset) / u.temperatureScale
                            : null,
                        })
                      }
                      unit={u.temperatureName}
                    />
                    <NumberField
                      label="Temperature lapse rate"
                      value={
                        s.atmosphere.lapseKPerM *
                        (units === "metric" ? 1000 : 1000 * U.ft) *
                        u.temperatureScale
                      }
                      onChange={(n) =>
                        weather({
                          lapseKPerM:
                            n /
                            ((units === "metric" ? 1000 : 1000 * U.ft) *
                              u.temperatureScale),
                        })
                      }
                      unit={
                        units === "metric"
                          ? "°C/km"
                          : `${u.temperatureName}/1000 ft`
                      }
                    />
                    <NumberField
                      label="Along-track wind"
                      value={s.windMs / u.speed}
                      onChange={(n) => set({ windMs: n * u.speed })}
                      unit={u.speedName}
                      hint="Positive is tailwind; negative is headwind."
                    />
                  </details>
                  <div className="weather-readout">
                    <span>
                      Density altitude
                      <strong>
                        {fmt(
                          analysis.result
                            ? analysis.result.at.densityAltitudeM / u.altitude
                            : null,
                        )}{" "}
                        {u.altitudeName}
                      </strong>
                    </span>
                    <span>
                      Temperature aloft
                      <strong>
                        {fmt(
                          analysis.result
                            ? (analysis.result.at.temperatureK - 273.15) *
                                u.temperatureScale +
                                u.temperatureOffset
                            : null,
                          1,
                        )}{" "}
                        {u.temperatureName}
                      </strong>
                    </span>
                  </div>
                </section>
                <section className="input-section">
                  <div className="input-section-heading">
                    <span>03</span>
                    <h3>Operating Point</h3>
                  </div>
                  <Field label="Objective">
                    <select
                      aria-label="Objective"
                      value={s.objective}
                      onChange={(e) =>
                        set({
                          objective: e.target.value as Scenario["objective"],
                          ...(["controls", "optimized"].includes(e.target.value)
                            ? { manualPowerW: null }
                            : {}),
                        })
                      }
                    >
                      {piston(engine) && (
                        <option value="controls">
                          RPM &amp; manifold pressure
                        </option>
                      )}
                      <option value="selected">Selected cruise power</option>
                      {engine.kind !== "jet" && (
                        <option value="optimized">
                          Percent power · best thrust
                        </option>
                      )}
                      <option value="fast">Maximum continuous cruise</option>
                      <option value="range">Maximum specific range</option>
                      <option value="endurance">Maximum endurance</option>
                    </select>
                  </Field>
                  {controls ? (
                    <div className="form-grid two">
                      <NumberField
                        label="Engine RPM"
                        value={s.propRPM * s.reductionRatio}
                        onChange={(n) => set({ propRPM: n / s.reductionRatio })}
                        unit="rpm"
                      />
                      <NumberField
                        label="Manifold pressure"
                        value={s.manifoldPressurePa / u.pressure}
                        onChange={(n) =>
                          set({ manifoldPressurePa: n * u.pressure })
                        }
                        unit={u.pressureName}
                      />
                    </div>
                  ) : (
                    <NumberField
                      label="Requested power"
                      value={
                        (["selected", "optimized"].includes(s.objective)
                          ? s.powerFraction
                          : (analysis.result?.point?.requestedFraction ??
                            NaN)) * 100
                      }
                      onChange={(n) => set({ powerFraction: n / 100 })}
                      unit="% rated"
                      min={20}
                      max={100}
                      disabled={
                        !["selected", "optimized"].includes(s.objective) ||
                        s.manualPowerW !== null
                      }
                    />
                  )}
                  {hasMixtureControl(engine) ? (
                    <>
                      <Field label="Mixture schedule">
                        <select
                          aria-label="Mixture schedule"
                          value={s.mixture}
                          onChange={(e) => {
                            const mixture = e.target
                              .value as Scenario["mixture"];
                            set({
                              mixture,
                              bsfcLbHpHr:
                                mixture === "rich"
                                  ? 0.6
                                  : mixture === "power"
                                    ? 0.5
                                    : 0.46,
                            });
                          }}
                        >
                          <option value="economy">Economy · ≤75% rated</option>
                          <option value="power">Best power · ≤75% rated</option>
                          <option value="rich">Full rich</option>
                        </select>
                      </Field>
                    </>
                  ) : (
                    <div className="field">
                      <div className="field-title">Fuel control</div>
                      <span>Automatic</span>
                    </div>
                  )}
                  {(a.retractableGear || a.gearMomentKgM !== 0) && (
                    <label className="checkbox-field">
                      <input
                        type="checkbox"
                        checked={s.gearDown}
                        onChange={(e) => set({ gearDown: e.target.checked })}
                      />
                      Landing gear extended
                    </label>
                  )}
                </section>
                <section className="input-section">
                  <div className="input-section-heading">
                    <span>04</span>
                    <h3>Loading & Fuel</h3>
                  </div>
                  <div className="form-grid two">
                    <NumberField
                      label="Planning fuel"
                      value={s.fuelM3 / u.volume}
                      onChange={(n) => set({ fuelM3: n * u.volume })}
                      unit={u.volumeName}
                    />
                    <NumberField
                      label="Reserve time"
                      value={s.reserveSeconds / 60}
                      onChange={(n) => set({ reserveSeconds: n * 60 })}
                      unit="min"
                    />
                  </div>
                  <small className="muted">
                    Tank reference: {fmt(a.fuelCapacityM3 / u.volume, 1)}{" "}
                    {u.volumeName}{" "}
                    {a.fuelBasis === "usable" ? "usable" : "capacity"}.
                  </small>
                  <details className="input-details">
                    <summary>Empty Weight, CG & Occupants</summary>
                    <NumberField
                      label="Aircraft empty weight"
                      value={s.emptyMassKg / u.mass}
                      onChange={(n) => {
                        resetInstallation((k) => k + 1);
                        set({ emptyMassKg: n * u.mass });
                      }}
                      unit={u.massName}
                    />
                    <NumberField
                      label="Aircraft empty CG"
                      value={s.emptyCGM / u.arm}
                      onChange={(n) => {
                        resetInstallation((k) => k + 1);
                        set({ emptyCGM: n * u.arm });
                      }}
                      unit={u.armName}
                      hint="Empty CG uses the manufacturer datum."
                    />
                    {a.stations.map((st) => (
                      <NumberField
                        key={st.id}
                        label={`${st.name} loading`}
                        value={(s.stationMasses[st.id] || 0) / u.mass}
                        onChange={(n) =>
                          set({
                            stationMasses: {
                              ...s.stationMasses,
                              [st.id]: n * u.mass,
                            },
                          })
                        }
                        unit={u.massName}
                      />
                    ))}
                    <NumberField
                      label="Fuel density"
                      value={s.fuelDensityKgM3 / u.density}
                      onChange={(n) =>
                        set({
                          fuelDensityKgM3: n * u.density,
                        })
                      }
                      unit={u.densityName}
                    />
                  </details>
                </section>
                <details className="input-section assumptions">
                  <summary>
                    Model Parameters & Overrides <span>+</span>
                  </summary>

                  {engine.kind !== "jet" && (
                    <>
                      {engine.kind === "turbo" && !engine.turboNormalizer && (
                        <NumberField
                          label="Rated manifold pressure"
                          value={s.ratedManifoldPa / u.pressure}
                          onChange={(n) =>
                            set({ ratedManifoldPa: n * u.pressure })
                          }
                          unit={u.pressureName}
                        />
                      )}
                      <NumberField
                        label="Propeller efficiency scale"
                        value={s.propEfficiency}
                        onChange={(n) => set({ propEfficiency: n })}
                        min={0.4}
                        max={0.9}
                      />
                      <NumberField
                        label="Climb effective power factor"
                        value={s.climbPowerFactor}
                        onChange={(n) => set({ climbPowerFactor: n })}
                        min={0.3}
                        max={0.9}
                        hint="Climb calibration factor."
                      />
                      <NumberField
                        label="Fuel BSFC"
                        value={s.bsfcLbHpHr}
                        onChange={(n) => set({ bsfcLbHpHr: n })}
                        unit="lb/(hp·h)"
                      />
                    </>
                  )}
                  <NumberField
                    label="Span efficiency"
                    value={s.oswald}
                    onChange={(n) => set({ oswald: n })}
                  />
                  <NumberField
                    label="Clean maximum lift coefficient"
                    value={s.cleanCLMax}
                    onChange={(n) => set({ cleanCLMax: n })}
                  />
                  <NumberField
                    label="Parasite drag coefficient (optional)"
                    value={s.cd0Override ?? NaN}
                    onChange={(n) =>
                      set({ cd0Override: Number.isFinite(n) ? n : null })
                    }
                    hint="Leave blank to fit the published cruise point."
                  />
                  {(a.retractableGear || a.gearMomentKgM !== 0) && (
                    <NumberField
                      label="Gear-down drag increment"
                      value={s.gearDragDelta}
                      onChange={(n) => set({ gearDragDelta: n })}
                    />
                  )}
                  {engine.kind !== "jet" && (
                    <>
                      <NumberField
                        label={
                          (a.engineCount ?? 1) > 1
                            ? "Entered shaft power per engine (optional)"
                            : "Entered shaft power (optional)"
                        }
                        value={
                          s.manualPowerW === null
                            ? NaN
                            : s.manualPowerW / u.power
                        }
                        onChange={(n) =>
                          set({
                            manualPowerW: Number.isFinite(n)
                              ? n * u.power
                              : null,
                          })
                        }
                        unit={u.powerName}
                        disabled={controls || s.objective === "optimized"}
                        hint="Single operating point only."
                      />
                      <NumberField
                        label={
                          (a.engineCount ?? 1) > 1
                            ? "Entered fuel flow per engine (optional)"
                            : "Entered fuel flow (optional)"
                        }
                        value={
                          s.manualFuelM3s === null
                            ? NaN
                            : s.manualFuelM3s / u.flow
                        }
                        onChange={(n) =>
                          set({
                            manualFuelM3s: Number.isFinite(n)
                              ? n * u.flow
                              : null,
                          })
                        }
                        unit={u.flowName}
                      />
                    </>
                  )}
                </details>
                <button
                  className="button secondary reset-button"
                  onClick={() => {
                    setScenario(defaultScenario(a));
                    resetInstallation((n) => n + 1);
                    setMessage("");
                  }}
                >
                  Reset to reference example ↺
                </button>
              </div>
            </details>
          </aside>
        )}
        <main className="workspace-content">
          {!isToolTab && (
            <div className="workspace-toolbar">
              <div>
                <span className="mini-aircraft">↗</span>
                <strong>
                  {tab === "data" ? "Source & Model Register" : a.name}
                </strong>
                {scenarioTab && (
                  <span className="toolbar-description">
                    {engine.ratedPowerW
                      ? fmt(
                          (engine.ratedPowerW * (a.engineCount ?? 1)) / u.power,
                        ) +
                        " " +
                        u.powerName
                      : "Turbojet"}{" "}
                    ·{" "}
                    {fmt(
                      analysis.result
                        ? analysis.result.load.massKg / u.mass
                        : null,
                    )}{" "}
                    {u.massName}
                  </span>
                )}
              </div>
              {scenarioTab && (
                <button
                  className="button ghost small"
                  disabled={!analysis.result?.point || pins.length >= 3}
                  onClick={() => setPins([...pins, saveEnvelope(s, name)])}
                >
                  + Pin comparison {pins.length > 0 && `(${pins.length}/3)`}
                </button>
              )}
            </div>
          )}
          {tab === "propulsion" && (
            <PropulsionView
              key={a.id + ":" + revision}
              a={a}
              engine={engine}
              s={s}
              set={set}
              units={units}
              analysis={analysis}
              pins={pins}
              solutions={solutions}
            />
          )}
          {tab === "performance" && (
            <PerformanceView
              onView={(target) => {
                const r = analysis.result;
                if (r?.point)
                  toolsRef.current?.view(
                    s,
                    target,
                    r.load.massKg,
                    r.at,
                    r.point.speedMs,
                  );
              }}
              a={a}
              stock={stock}
              engine={engine}
              s={s}
              set={set}
              units={units}
            />
          )}
          {tab === "mission" && trip && (
            <MissionView
              result={trip}
              onView={() => {
                const cruise = trip.points.find((p) => p.phase === "Cruise");
                const at = analysis.result?.at;
                if (cruise && at)
                  toolsRef.current?.view(
                    s,
                    "envelope",
                    cruise.massKg,
                    at,
                    cruise.tasMs,
                    trip.points,
                  );
              }}
              s={s}
              set={set}
              units={units}
            />
          )}
          {tab === "loading" && (
            <WeightView
              landingFuel={trip?.summary?.remainingM3}
              key={a.id}
              a={a}
              s={s}
              set={set}
              units={units}
            />
          )}
          <EngineSwap
            key={a.id + ":" + revision}
            visible={tab === "loading" || tab === "propulsion"}
            a={a}
            s={s}
            set={set}
            units={units}
            engine={engine}
            stock={stock}
          />
          {tab === "data" && <DataLibrary />}
          <FlightTools
            ref={toolsRef}
            units={units}
            tab={tab}
            onNavigate={navigate}
          />
          {scenarioTab && pins.length > 0 && (
            <div className="card table-card comparison-card">
              <div className="card-heading">
                <div>
                  <h3>Pinned Comparisons</h3>
                  <p>Each snapshot retains its own conditions and loading.</p>
                </div>
                <button className="text-button" onClick={() => setPins([])}>
                  Clear all
                </button>
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Scenario</th>
                      <th>Altitude ({u.altitudeName})</th>
                      <th>TAS ({u.speedName})</th>
                      <th>Fuel ({u.flowName})</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {pins.map((pin, i) => {
                      const ac = aircraft.find(
                          (x) => x.id === pin.scenario.aircraftId,
                        )!,
                        en = engines.find(
                          (x) => x.id === pin.scenario.engineId,
                        )!,
                        st = engines.find((x) => x.id === ac.engineId)!;
                      const point = analyze(ac, st, en, pin.scenario).result
                        ?.point;
                      return (
                        <tr key={i}>
                          <td>
                            <strong>{pin.name}</strong>
                            <small>{ac.name}</small>
                            {tab === "propulsion" && (
                              <small>
                                {en.name} ·{" "}
                                {
                                  propellers.find(
                                    (pr) => pr.id === pin.scenario.propellerId,
                                  )?.name
                                }
                              </small>
                            )}
                          </td>
                          <td>{fmt(pin.scenario.altitudeM / u.altitude)}</td>
                          <td>
                            {fmt(point ? point.speedMs / u.speed : null, 1)}
                          </td>
                          <td>
                            {fmt(point ? point.fuelM3s / u.flow : null, 1)}
                          </td>
                          <td>
                            <button
                              className="text-button"
                              onClick={() => {
                                setScenario(structuredClone(pin.scenario));
                                resetInstallation((n) => n + 1);
                                setName(pin.name);
                                setMessage("Pinned scenario restored.");
                              }}
                            >
                              Restore
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
      <footer className="site-footer">
        <a href="https://strommen.ch">Calculated on strommen.ch</a>
      </footer>
    </div>
  );
}
