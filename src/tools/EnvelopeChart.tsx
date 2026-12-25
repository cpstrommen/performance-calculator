import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { PointerEvent, KeyboardEvent } from "react";
import type { TripPoint } from "./scenario";
import type { Units } from "../core/types";
import { toolUnits } from "./toolUnits";
import { U } from "../core/units";
import { standardAtmosphere, maxMach } from "./airdata";
import type { AirDataPoint } from "./airdata";
import {
  cruisePoints,
  axisSpeed,
  axisMach,
  speedAxes,
  envelopeOutline,
  flightProfiles,
} from "./envelope";
import type { EnvelopeAircraft, EnvelopeSettings, PlotPoint } from "./envelope";
import { icingWindows, withinIcing } from "./icing";
import {
  engineBands,
  enginePolygons,
  inProbeRegion,
  precipitation,
} from "./testConditions";

export const icingColors: Record<string, string> = {
  "c-continuous": "var(--icing-continuous)",
  "c-takeoff": "var(--climb-line)",
  "c-intermittent": "var(--icing-intermittent)",
  "c-extension": "var(--icing-intermittent)",
  "o-drizzle": "var(--icing-drizzle)",
  "o-rain": "var(--icing-rain)",
  "d-crystal": "var(--icing-crystal)",
};
function bandsFor(
  id: string,
  temperatureOffset: number,
  ceiling: number,
  takeoffSurfaceFt: number,
) {
  const matches = (h: number) => {
    const sat =
      standardAtmosphere(h * U.ft).temperatureK - 273.15 + temperatureOffset;
    if (id === "glaciated" || id === "mixed") return inProbeRegion(id, h, sat);
    return withinIcing(id, h, sat, takeoffSurfaceFt);
  };
  const intervals: [number, number][] = [];
  let start: number | null = matches(0) ? 0 : null,
    previous = 0,
    prevMatch = matches(0);
  for (
    let h = Math.min(125, ceiling);
    previous < ceiling;
    h = Math.min(h + 125, ceiling)
  ) {
    const next = matches(h);
    if (next !== prevMatch) {
      let lo = previous,
        hi = h;
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2;
        if (matches(mid) === prevMatch) lo = mid;
        else hi = mid;
      }
      const edge = (lo + hi) / 2;
      if (next) start = edge;
      else if (start !== null) {
        intervals.push([start, edge]);
        start = null;
      }
    }
    previous = h;
    prevMatch = next;
  }
  if (start !== null) intervals.push([start, ceiling]);
  return intervals;
}
export function EnvelopeChart({
  a,
  units,
  settings,
  mode,
  visibleIcing,
  includeExtension,
  takeoffSurfaceFt,
  calculatorPoint,
  markerLabel,
  trace,
  inspection,
  onInspect,
}: {
  a: EnvelopeAircraft;
  units: Units;
  settings: EnvelopeSettings;
  mode: "envelope" | "icing";
  visibleIcing: string[];
  includeExtension: boolean;
  takeoffSurfaceFt: number;
  calculatorPoint: AirDataPoint | null;
  markerLabel: string;
  trace?: TripPoint[];
  inspection: PlotPoint | null;
  onInspect: (point: PlotPoint) => void;
}) {
  const u = toolUnits(units);
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1100);
  const id = useId().replace(/:/g, "");
  useEffect(() => {
    if (!container.current) return;
    const observer = new ResizeObserver((entries) =>
      setWidth(Math.max(300, Math.min(1440, entries[0].contentRect.width))),
    );
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  const tripSegments = useMemo(() => {
    if (!trace) return [];
    const phases = trace.map((p) => p.phase);
    const start = phases.indexOf("Cruise");
    const descent = phases.lastIndexOf("Cruise") + 1;
    // Keep both changes of speed on the level segment at cruise altitude.
    return [
      {
        phase: "Climb",
        points: trace.slice(0, start),
        color: "var(--climb-line)",
      },
      {
        phase: "Cruise",
        points: trace.slice(start - 1, descent + 1),
        color: "var(--cruise-point)",
      },
      {
        phase: "Descent",
        points: trace.slice(descent),
        color: "var(--arrival-line)",
      },
    ].filter(({ points }) => points.length > 1);
  }, [trace]);
  const outline = useMemo(() => envelopeOutline(a, settings), [a, settings]);
  const profiles = useMemo(
    () =>
      mode === "envelope" && !trace
        ? flightProfiles(a, settings).filter((p) =>
            p.kind === "climb" ? settings.showClimb : settings.showArrival,
          )
        : [],
    [a, settings, mode, trace],
  );
  const cruise = useMemo(() => cruisePoints(a, settings), [a, settings]);
  const ceiling = outline.upper.at(-1)?.altitudeFt ?? 0;
  const icingMode = mode === "icing";
  const hasLayer = (name: string) => icingMode && visibleIcing.includes(name);
  const shading = useMemo(
    () =>
      (icingMode ? icingWindows : [])
        .filter(
          (w) =>
            visibleIcing.includes(w.id) ||
            (includeExtension &&
              w.id === "c-extension" &&
              visibleIcing.includes("c-intermittent")),
        )
        .map((w) => ({
          ...w,
          intervals: bandsFor(
            w.id,
            settings.isaOffsetC,
            ceiling,
            takeoffSurfaceFt,
          ),
        })),
    [
      ceiling,
      icingMode,
      settings.isaOffsetC,
      visibleIcing,
      includeExtension,
      takeoffSurfaceFt,
    ],
  );
  const W = width,
    H = width < 600 ? 440 : 560,
    left = width < 600 ? 59 : 72,
    right = 22,
    top = 24,
    bottom = 53;
  const maxEnvelopeMach = Math.max(...outline.upper.map((p) => p.mach), 0.2);
  const isMach = settings.speedAxis === "mach";
  const axisTitle = speedAxes[settings.speedAxis];
  const speed = (p: PlotPoint) => axisSpeed(settings, p);
  const markerSpeed = calculatorPoint?.[settings.speedAxis] ?? 0;
  const maximum = Math.max(
    ...outline.upper.map((p) => speed(p) * 1.08),
    trace?.reduce((m, p) => Math.max(m, speed(p) * 1.05), 0) ?? 0,
    markerSpeed * 1.07,
    inspection ? speed(inspection) * 1.04 : 0,
  );
  const step = maximum > 800 ? 100 : maximum > 250 ? 50 : 25;
  const xMax = isMach
    ? Math.min(maxMach, Math.ceil(Math.max(maximum, 0.2) * 20) / 20)
    : Math.max(step, Math.ceil(maximum / step) * step);
  const yMin = Math.min(
    Math.floor(
      (trace?.reduce((h, p) => Math.min(h, p.altitudeFt), 0) ?? 0) / 1000,
    ) * 1000,
    calculatorPoint
      ? Math.floor(calculatorPoint.pressureAltitude / 1000) * 1000
      : 0,
    inspection ? Math.floor(inspection.altitudeFt / 1000) * 1000 : 0,
  );
  const yMax = Math.min(
    104980,
    Math.ceil(
      Math.max(
        a.ceilingFt * 1.06,
        calculatorPoint ? calculatorPoint.pressureAltitude * 1.06 : 0,
        inspection ? inspection.altitudeFt * 1.04 : 0,
      ) / 5000,
    ) * 5000,
  );
  const px = (m: number) => left + (m / xMax) * (W - left - right);
  const pointX = (p: PlotPoint) => px(speed(p));
  const py = (h: number) =>
    H - bottom - ((h - yMin) / (yMax - yMin)) * (H - top - bottom);
  const path = (points: PlotPoint[]) =>
    points
      .map((p, i) => `${i ? "L" : "M"}${pointX(p)},${py(p.altitudeFt)}`)
      .join(" ");
  const outlinePath = path(outline.polygon) + " Z";
  const plotWidth = W - left - right;
  const bandRect = (lo: number, hi: number) => ({
    x: left,
    y: py(hi),
    width: plotWidth,
    height: py(lo) - py(hi),
  });
  const showEngine = hasLayer("engine-ice"),
    showProbe = hasLayer("amc-probe");
  const engineAreas = useMemo(
    () =>
      showEngine
        ? Object.entries(engineBands).map(([key, b]) => ({
            key,
            ...b,
            polygons: enginePolygons(
              b,
              settings.isaOffsetC,
              maxEnvelopeMach,
              ceiling,
            ),
          }))
        : [],
    [showEngine, settings.isaOffsetC, maxEnvelopeMach, ceiling],
  );
  const probeAreas = useMemo(
    () =>
      showProbe
        ? ["mixed", "glaciated"].map((phase) => ({
            phase,
            intervals: bandsFor(phase, settings.isaOffsetC, ceiling, 0),
          }))
        : [],
    [showProbe, settings.isaOffsetC, ceiling],
  );

  function inspect(event: PointerEvent<SVGSVGElement>) {
    const svg = event.currentTarget,
      matrix = svg.getScreenCTM();
    if (!matrix) return;
    const screen = svg.createSVGPoint();
    screen.x = event.clientX;
    screen.y = event.clientY;
    const local = screen.matrixTransform(matrix.inverse());
    if (
      local.x < left ||
      local.x > W - right ||
      local.y < top ||
      local.y > H - bottom
    )
      return;
    const value = ((local.x - left) / (W - left - right)) * xMax;
    const altitudeFt =
      yMax - ((local.y - top) / (H - top - bottom)) * (yMax - yMin);
    onInspect({
      mach: axisMach(settings, value, altitudeFt),
      altitudeFt,
      name: "Selected Point",
    });
  }
  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (
      ![
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
        "Enter",
        " ",
      ].includes(event.key)
    )
      return;
    event.preventDefault();
    const h =
      inspection?.altitudeFt ??
      calculatorPoint?.pressureAltitude ??
      a.ceilingFt * 0.6;
    const x = inspection
      ? speed(inspection)
      : calculatorPoint
        ? markerSpeed
        : xMax * 0.6;
    const horizontalStep = isMach ? 0.01 : 1;
    const altitudeFt = Math.max(
      yMin,
      Math.min(
        yMax,
        h +
          (event.key === "ArrowUp"
            ? 500
            : event.key === "ArrowDown"
              ? -500
              : 0),
      ),
    );
    const value = Math.max(
      0,
      Math.min(
        xMax,
        x +
          (event.key === "ArrowRight"
            ? horizontalStep
            : event.key === "ArrowLeft"
              ? -horizontalStep
              : 0),
      ),
    );
    onInspect({
      mach: axisMach(settings, value, altitudeFt),
      altitudeFt,
      name: "Selected Point",
    });
  }
  return (
    <div
      className="envelope-chart"
      ref={container}
      data-testid={`${mode}-chart`}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${a.make} ${a.model} ${a.variant}: ${axisTitle} versus pressure altitude ${mode === "icing" ? "with icing windows" : "flight envelope"}`}
        tabIndex={0}
        onPointerDown={inspect}
        onKeyDown={keyboard}
      >
        <desc>
          Click the plot to inspect a flight condition. Arrow keys move the
          selected point by {isMach ? "0.01 Mach" : "one knot"} or 500 feet. The
          numeric inspection controls are an alternative.
        </desc>
        <defs>
          <clipPath id={`${id}-envelope`}>
            <path d={outlinePath} />
          </clipPath>
          <clipPath id={`${id}-probe`}>
            {probeAreas.map(({ phase, intervals }) =>
              intervals.map(([lo, hi], index) => (
                <rect
                  key={phase + index}
                  {...bandRect(lo, hi)}
                  data-icing-window={"amc-" + phase}
                />
              )),
            )}
          </clipPath>
          {hasLayer("heavy-rain") && (
            <clipPath id={`${id}-rain`}>
              <rect data-icing-window="heavy-rain" {...bandRect(0, 10000)} />
            </clipPath>
          )}
          <clipPath id={`${id}-plot`}>
            <rect
              x={left}
              y={top}
              width={W - left - right}
              height={H - top - bottom}
            />
          </clipPath>
          {precipitation.map((layer) => {
            const max = Math.max(...layer.table.map(([, v]) => v));
            return (
              <linearGradient
                key={layer.id}
                id={id + layer.id}
                x1="0%"
                y1="100%"
                x2="0%"
                y2="0%"
              >
                {layer.table.map(([h, c]) => (
                  <stop
                    key={h}
                    offset={h / 46000}
                    stopColor={layer.color}
                    stopOpacity={0.05 + (0.38 * c) / max}
                  />
                ))}
              </linearGradient>
            );
          })}
          {shading.map((w, i) => (
            <pattern
              key={w.id}
              id={`${id}-${w.id}`}
              width={w.id === "d-crystal" ? 14 : 9 + i * 2}
              height={w.id === "d-crystal" ? 14 : 9 + i * 2}
              patternUnits="userSpaceOnUse"
              patternTransform={
                w.id === "d-crystal"
                  ? "rotate(0)"
                  : `rotate(${i % 2 ? 35 : -35})`
              }
            >
              {w.id === "d-crystal" ? (
                <circle
                  cx={7}
                  cy={7}
                  r={1.7}
                  fill={icingColors[w.id]}
                  opacity={0.32}
                />
              ) : (
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="18"
                  stroke={icingColors[w.id]}
                  strokeWidth="1"
                  opacity=".32"
                />
              )}
            </pattern>
          ))}
        </defs>
        <text x={left} y="13" className="envelope-axis-title">
          Pressure altitude ({u.altitudeName})
        </text>
        {Array.from({ length: 7 }, (_, i) => {
          const h = yMin + ((yMax - yMin) * i) / 6,
            value = h * u.height;
          return (
            <g key={`h${i}`}>
              <line
                x1={left}
                x2={W - right}
                y1={py(h)}
                y2={py(h)}
                className="gridline"
              />
              <text x={left - 9} y={py(h) + 4} textAnchor="end">
                {Math.round(value / 100) * 100 === 0
                  ? "0"
                  : Math.round(value / 100) * 100 >= 1000
                    ? `${Math.round(value / 100) / 10}k`
                    : Math.round(value).toLocaleString()}
              </text>
            </g>
          );
        })}
        {Array.from({ length: 6 }, (_, i) => {
          const m = (xMax * i) / 5;
          return (
            <g key={`m${i}`}>
              <line
                x1={px(m)}
                x2={px(m)}
                y1={top}
                y2={H - bottom}
                className="gridline vertical"
              />
              <text x={px(m)} y={H - bottom + 23} textAnchor="middle">
                {m.toFixed(isMach ? 2 : 0)}
              </text>
            </g>
          );
        })}
        <g clipPath={`url(#${id}-plot)`}>
          <path
            d={outlinePath}
            fill="var(--accent)"
            fillOpacity=".045"
            stroke="none"
          />
          {profiles.length > 0 && (
            <g
              clipPath={`url(#${id}-envelope)`}
              pointerEvents="none"
              aria-hidden="true"
            >
              {profiles.map((low) => {
                if (low.level !== "Minimum" || low.points.length < 2)
                  return null;
                const high = profiles.find(
                  (p) => p.kind === low.kind && p.level === "Maximum",
                );
                if (!high || high.points.length < 2) return null;
                // Follow one boundary out and the other back at matching altitudes.
                const band = low.points.concat([...high.points].reverse());
                return (
                  <path
                    key={low.kind}
                    data-profile-band={low.kind}
                    d={path(band) + " Z"}
                    fill={low.color}
                    fillOpacity={0.13}
                    stroke="none"
                  />
                );
              })}
            </g>
          )}
          {icingMode && (
            <g
              data-testid="icing-window-overlays"
              clipPath={`url(#${id}-envelope)`}
            >
              <g clipPath={showProbe ? `url(#${id}-probe)` : undefined}>
                <g
                  clipPath={
                    hasLayer("heavy-rain") ? `url(#${id}-rain)` : undefined
                  }
                >
                  {precipitation
                    .filter((layer) => hasLayer(layer.id))
                    .map((layer) => (
                      <rect
                        key={layer.id}
                        data-icing-window={layer.id}
                        {...bandRect(0, 46000)}
                        fill={"url(#" + id + layer.id + ")"}
                        stroke={layer.color}
                      />
                    ))}
                  {engineAreas.map(({ key, color, name, polygons }) => (
                    <g key={key} data-icing-window={"engine-" + key}>
                      {polygons.map((points, i) => (
                        <path
                          key={i}
                          d={path(points) + " Z"}
                          fill={color}
                          fillOpacity={0.12}
                          stroke={color}
                          strokeOpacity={0.78}
                          strokeWidth={1.3}
                        >
                          <title>{name}</title>
                        </path>
                      ))}
                    </g>
                  ))}
                  {shading.map((w) => {
                    const color = icingColors[w.id];
                    return (
                      <g key={w.id} data-icing-window={w.id}>
                        {w.intervals.map(([lo, hi], i) => (
                          <g key={i}>
                            <rect
                              {...bandRect(lo, hi)}
                              fill={color}
                              opacity={w.id === "c-extension" ? 0.035 : 0.08}
                            />
                            <rect
                              {...bandRect(lo, hi)}
                              fill={`url(#${id}-${w.id})`}
                            />
                            {[lo, hi].map((h, j) => (
                              <line
                                key={j}
                                x1={left}
                                x2={W - right}
                                y1={py(h)}
                                y2={py(h)}
                                stroke={color}
                                strokeWidth={1.5}
                                strokeDasharray={
                                  w.id === "c-extension" ? "3 5" : undefined
                                }
                              />
                            ))}
                          </g>
                        ))}
                      </g>
                    );
                  })}
                </g>
              </g>
            </g>
          )}
          <path
            d={outlinePath}
            fill="none"
            stroke="var(--text)"
            strokeWidth="2.5"
            data-testid="operating-envelope"
          />
          {trace && (
            <g data-testid="trip-trace">
              {tripSegments.map(({ phase, points, color }) => (
                <path
                  key={phase}
                  data-phase={phase}
                  d={path(points)}
                  stroke={color}
                  strokeWidth={3.5}
                  fill="none"
                >
                  <title>{phase}</title>
                </path>
              ))}
              {[trace[0], trace.at(-1)!].map((p, i) => (
                <circle
                  key={p.phase}
                  cx={pointX(p)}
                  cy={py(p.altitudeFt)}
                  r={5}
                  fill={i ? "var(--arrival-line)" : "var(--climb-line)"}
                  stroke="var(--background)"
                >
                  <title>{p.phase}</title>
                </circle>
              ))}
            </g>
          )}
          {mode === "envelope" && !trace && (
            <>
              {settings.showClean && (
                <path
                  d={path(outline.clean)}
                  stroke="var(--chart-reference)"
                  strokeWidth="1.3"
                  strokeDasharray="3 5"
                  fill="none"
                  data-testid="clean-lift-boundary"
                />
              )}
              {profiles.map((p) => (
                <path
                  key={p.name}
                  d={path(p.points)}
                  fill="none"
                  stroke={p.color}
                  strokeWidth={
                    p.kind === "climb"
                      ? p.level === "Medium"
                        ? 3.8
                        : 2.8
                      : p.level === "Medium"
                        ? 1.8
                        : 1.4
                  }
                  strokeDasharray={p.dashed}
                  data-profile-kind={p.kind}
                  aria-label={p.name}
                >
                  <title>{p.name}</title>
                </path>
              ))}
              {settings.showCruise &&
                cruise.map((p, i) => (
                  <g
                    key={p.name}
                    role="button"
                    tabIndex={0}
                    aria-label={p.name}
                    className="cruise-point"
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      onInspect(p);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        event.stopPropagation();
                        onInspect(p);
                      }
                    }}
                  >
                    <circle
                      cx={pointX(p)}
                      cy={py(p.altitudeFt)}
                      r="7"
                      fill="var(--cruise-point)"
                      stroke="var(--background)"
                      strokeWidth="2"
                    />
                    <text
                      x={pointX(p) + 11}
                      y={py(p.altitudeFt) + 4}
                      className="cruise-point-label"
                    >
                      {i + 1}
                    </text>
                    <title>{p.name}</title>
                  </g>
                ))}
            </>
          )}
          {calculatorPoint && (
            <g
              data-testid={
                markerLabel === "Calculator"
                  ? "calculator-marker"
                  : "scenario-marker"
              }
            >
              <path
                d={`M${px(markerSpeed)},${py(calculatorPoint.pressureAltitude) - 9} l9,9 -9,9 -9,-9 Z`}
                fill="var(--chart-marker)"
                stroke="var(--text)"
                strokeWidth="2"
              />
              <text
                x={Math.min(W - right - 84, px(markerSpeed) + 13)}
                y={py(calculatorPoint.pressureAltitude) - 12}
                className="envelope-marker-label"
              >
                {markerLabel}
              </text>
            </g>
          )}
          {inspection && (
            <g data-testid="inspection-marker">
              <line
                x1={left}
                x2={W - right}
                y1={py(inspection.altitudeFt)}
                y2={py(inspection.altitudeFt)}
                stroke="var(--text-subtle)"
                strokeDasharray="3 5"
              />
              <line
                x1={pointX(inspection)}
                x2={pointX(inspection)}
                y1={top}
                y2={H - bottom}
                stroke="var(--text-subtle)"
                strokeDasharray="3 5"
              />
              <circle
                cx={pointX(inspection)}
                cy={py(inspection.altitudeFt)}
                r="5"
                fill="var(--text)"
                stroke="var(--background)"
                strokeWidth="2"
              />
            </g>
          )}
        </g>
        <text
          x={(left + W - right) / 2}
          y={H - 7}
          textAnchor="middle"
          className="envelope-axis-title"
        >
          {axisTitle}
        </text>
      </svg>
    </div>
  );
}
