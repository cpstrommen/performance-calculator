import data from "../../data/explorer/icing.json";
import { U } from "../core/units";
import { fluxUnit, standardAtmosphere } from "./airdata";
import type { PlotPoint } from "./envelope";
import type { AirDataPoint } from "./airdata";
import { lerp, withinIcing } from "./icing";

export const precipitation = [
  {
    id: "b-rain",
    name: "Appendix B · rain",
    color: "var(--icing-b-rain)",
    table: data.rainWater,
    diameter: 2.66,
    seconds: 180,
    content: "RWC",
  },
  {
    id: "b-hail",
    name: "Appendix B · hail",
    color: "var(--icing-b-hail)",
    table: data.hailWater,
    diameter: 16,
    seconds: 30,
    content: "HWC",
  },
];
export const testLayers = [
  {
    id: "engine-ice",
    name: "§33.68 · glaze / rime",
    color: "var(--icing-glaze)",
  },
  {
    id: "amc-probe",
    name: "AMC 25.1324 · probe filter",
    color: "var(--icing-amc)",
  },
  {
    id: "heavy-rain",
    name: "§25.1323 · heavy rain filter",
    color: "var(--icing-heavy)",
  },
  ...precipitation,
];

// Table 1 gives rounded Celsius and Fahrenheit columns. Use Celsius throughout.
export const engineBands = {
  glaze: { min: -6, max: -4, color: "var(--icing-glaze)", name: "Glaze" },
  rime: {
    min: -23,
    max: -18,
    color: "var(--icing-rime)",
    name: "Rime / jet rime hold",
  },
  jet: { min: -12, max: -8, color: "var(--icing-jet)", name: "Jet glaze hold" },
  prop: {
    min: -17,
    max: -12,
    color: "var(--icing-prop)",
    name: "Turboprop hold",
  },
};
type Band = (typeof engineBands)[keyof typeof engineBands];
// Actual total temperature, independent of the recovery of an individual sensor.
export function totalTemperature(sat: number, mach: number) {
  return (sat + 273.15) * (1 + 0.2 * mach ** 2) - 273.15;
}
export function inEngineBand(b: Band, tat: number) {
  return tat >= b.min - 1e-8 && tat <= b.max + 1e-8;
}
// The horizontal slice of a TAT band at one altitude. Additional breakpoints
// put the tips precisely at Mach zero and the right edge of the displayed plot.
export function enginePolygons(
  b: Band,
  offset: number,
  xMax: number,
  yMax: number,
  yMin = 0,
) {
  const hTop = Math.min(yMax, 32000 / U.ft);
  const bottom = Math.max(yMin, -5000 / U.ft);
  const levels = new Set([bottom, hTop]);
  for (let h = bottom + 100; h < hTop; h += 100) levels.add(h);
  for (const m of [0, xMax]) {
    for (const t of [b.min, b.max]) {
      const k = (273.15 + t) / (1 + 0.2 * m * m) - offset;
      for (const h of [(288.15 - k) / 0.0065, 20000 + (k - 216.65) / 0.001]) {
        if (h / U.ft > bottom && h / U.ft < hTop) levels.add(h / U.ft);
      }
    }
  }
  for (const h of [11000, 20000]) if (h / U.ft < hTop) levels.add(h / U.ft);
  const polygons: PlotPoint[][] = [];
  let left: PlotPoint[] = [],
    right: PlotPoint[] = [];
  function finish() {
    if (left.length >= 2) polygons.push([...left, ...right.reverse()]);
    left = [];
    right = [];
  }
  for (const altitudeFt of [...levels].sort((a, b) => a - b)) {
    const k = standardAtmosphere(altitudeFt * U.ft).temperatureK + offset;
    if (k <= 0) continue;
    const at = (t: number) =>
      Math.sqrt(Math.max(0, 5 * ((273.15 + t) / k - 1)));
    const lo = at(b.min);
    if (k - 273.15 > b.max + 1e-8 || lo > xMax + 1e-8) {
      finish();
      continue;
    }
    left.push({ altitudeFt, mach: lo });
    right.push({ altitudeFt, mach: Math.min(xMax, at(b.max)) });
  }
  finish();
  return polygons;
}

export type ProbePhase = "mixed" | "glaciated";
export function inProbeRegion(phase: ProbePhase, h: number, sat: number) {
  const base = withinIcing("d-crystal", h, sat);
  // AMC 25.1324 section 12 describes test conditions, not a closed polygon.
  // These projected regions combine Appendix P with the cited encounter ranges.
  if (phase === "mixed")
    return sat >= -40 && sat <= 0 && (base || (h >= 20000 && h <= 30000));
  const isa = standardAtmosphere(h * U.ft).temperatureK - 273.15;
  return (
    base || (h > 30000 && h <= 55000 && sat >= -70 && sat <= isa + 30 + 1e-8)
  );
}
export function probeTestTwc(phase: ProbePhase, h: number, sat: number) {
  if (!inProbeRegion(phase, h, sat)) return null;
  const points: number[][] = [];
  for (const curve of data.amcPeakCurves) {
    const water = lerp(curve.points, h);
    if (water !== null) points.push([curve.temperatureC, water]);
  }
  const exact = points.find(([t]) => Math.abs(t - sat) < 1e-7);
  const peak = exact ? exact[1] : lerp(points, sat);
  return peak === null ? null : phase === "mixed" ? peak * 0.65 * 1.175 : peak;
}

export interface TestResult {
  name: string;
  layer: string;
  inside: boolean;
  basis: string | { maxFt: number } | { tat: Band };
  content: string;
  water: number | null;
  flux: number | null;
  particles: string;
  seconds: number | null;
  extentNm?: number;
  duration?: string;
}

export function testConditions(p: AirDataPoint, visible: string[]) {
  const rows: TestResult[] = [];
  const speed = p.ktas * U.knot,
    h = p.pressureAltitude;
  const add = (r: Omit<TestResult, "flux">) => {
    if (!visible.includes(r.layer)) return;
    const water = r.inside ? r.water : null;
    rows.push({
      ...r,
      water,
      flux: water === null ? null : (water * speed) / 1000 / fluxUnit,
    });
  };
  if (visible.includes("engine-ice")) {
    const tat = totalTemperature(p.sat, p.mach);
    const engine = (
      band: Band,
      name: string,
      water: number,
      particles: string,
      duration: string,
    ) =>
      add({
        name,
        layer: "engine-ice",
        inside: inEngineBand(band, tat),
        basis: { tat: band },
        content: "Min LWC",
        water,
        particles,
        duration,
        seconds: null,
      });
    const operation = "10 min idle descent · stabilized cycles at higher power";
    const hold = "Stabilized cycles, 45 min maximum";
    engine(engineBands.glaze, "Glaze", 2, "MVD 25–35 μm", operation);
    engine(engineBands.rime, "Rime", 1, "MVD 15–25 μm", operation);
    for (const [kind, glaze, rime] of [
      ["Turbojet / turbofan", engineBands.jet, engineBands.rime],
      ["Turboprop", engineBands.prop, engineBands.prop],
    ] as const) {
      engine(
        glaze,
        kind + " · glaze hold (1)",
        1.7,
        "MVD 20–30 μm",
        "1 min, then phase 2",
      );
      engine(
        glaze,
        kind + " · glaze hold (2)",
        0.3,
        "MVD 20–30 μm",
        "6 min, repeat · " + hold,
      );
      engine(rime, kind + " · rime hold", 0.25, "MVD 20–30 μm", hold);
    }
  }
  if (visible.includes("amc-probe")) {
    for (const phase of ["mixed", "glaciated"] as const) {
      const mixed = phase === "mixed";
      add({
        name: mixed ? "AMC · mixed phase" : "AMC · glaciated",
        layer: "amc-probe",
        basis: mixed
          ? "2.6 NM reference · modeled"
          : "Peak concentration · modeled",
        inside: inProbeRegion(phase, h, p.sat),
        content: "TWC",
        water: probeTestTwc(phase, h, p.sat),
        particles: "MMD 50–200 μm" + (mixed ? " · droplets 20 μm MVD" : ""),
        duration: "≥2 min",
        seconds: null,
      });
    }
  }
  for (const r of data.heavyRain) {
    add({
      name: "§25.1323 · heavy rain",
      layer: "heavy-rain",
      basis: { maxFt: 10000 },
      inside: h >= 0 && h <= 10000,
      water: r.lwc,
      content: "LWC",
      particles: "MVD " + r.mvdUm + " μm",
      extentNm: r.extentNm,
      seconds: speed > 0 ? (r.extentNm * U.nm) / speed : null,
    });
  }
  for (const r of precipitation) {
    const water = lerp(r.table, h);
    add({
      name: r.name,
      layer: r.id,
      inside: water !== null,
      water,
      basis: { maxFt: 46000 },
      content: r.content,
      particles: "Median " + r.diameter + " mm",
      seconds: r.seconds,
    });
  }
  return rows;
}
