import { envelopeAircraft } from "./aircraft";
import type { EnvelopeAircraft } from "./aircraft";
export { envelopeAircraft, envelopeSources } from "./aircraft";
export type { EnvelopeAircraft } from "./aircraft";
import {
  AIR,
  airDataAt,
  casFromMach,
  machFromCas,
  standardAtmosphere,
} from "./airdata";
import type { AirDataPoint } from "./airdata";
import { U, clamp } from "../core/units";

export const speedAxes = { mach: "Mach", kcas: "KCAS", ktas: "KTAS" } as const;
export type SpeedAxis = keyof typeof speedAxes;
export interface EnvelopeSettings {
  speedAxis: SpeedAxis;
  aircraftId: string;
  weightFraction: number;
  isaOffsetC: number;
  flapLimitKcas?: number;
  clMaxClean: number;
  clMaxLanding: number;
  transitionFt: number;
  cruiseAltitudeFt: number;
  showClimb: boolean;
  showArrival: boolean;
  showCruise: boolean;
  showClean: boolean;
}
export const defaultEnvelopeAircraft = envelopeAircraft.find(
  (a) => a.model === "E175" && a.variant === "LR",
)!;
export function settingsForAircraft(
  a: EnvelopeAircraft,
  previous?: EnvelopeSettings,
): EnvelopeSettings {
  return {
    aircraftId: a.id,
    speedAxis: previous?.speedAxis ?? "mach",
    weightFraction: 0.8,
    isaOffsetC: previous?.isaOffsetC ?? 0,
    clMaxClean: a.clMaxClean,
    clMaxLanding: a.clMaxLanding,
    transitionFt: 3000,
    cruiseAltitudeFt:
      a.model === "Concorde"
        ? 55000
        : Math.round(Math.min(a.ceilingFt * 0.86, 41000) / 500) * 500,
    showClimb: previous?.showClimb ?? true,
    showArrival: previous?.showArrival ?? true,
    showCruise: previous?.showCruise ?? true,
    showClean: previous?.showClean ?? true,
  };
}
export function validateEnvelope(s: EnvelopeSettings) {
  const errors: string[] = [];
  if (!Object.hasOwn(speedAxes, s.speedAxis))
    errors.push("Choose Mach, KCAS or KTAS.");
  if (!Number.isFinite(s.weightFraction) || s.weightFraction <= 0)
    errors.push("Reference weight must be positive.");
  if (
    !Number.isFinite(s.isaOffsetC) ||
    s.isaOffsetC < -180 ||
    s.isaOffsetC > 200
  )
    errors.push("ISA temperature offset must be between −180 and +200 °C.");
  if (
    ![s.clMaxClean, s.clMaxLanding].every(
      (n) => Number.isFinite(n) && n >= 0.5 && n <= 4,
    )
  )
    errors.push("Lift coefficients must be between 0.5 and 4.");
  if (
    s.flapLimitKcas !== undefined &&
    !(Number.isFinite(s.flapLimitKcas) && s.flapLimitKcas > 0)
  )
    errors.push("Flap speed limit must be positive.");
  if (s.clMaxLanding < s.clMaxClean)
    errors.push("Landing CLmax must be at least the clean CLmax.");
  if (
    !Number.isFinite(s.transitionFt) ||
    s.transitionFt < 500 ||
    s.transitionFt > 15000
  )
    errors.push("Configuration transition altitude must be 500–15,000 ft.");
  if (
    !Number.isFinite(s.cruiseAltitudeFt) ||
    s.cruiseAltitudeFt < 1000 ||
    s.cruiseAltitudeFt > 60000
  )
    errors.push("Profile top altitude must be 1,000–60,000 ft.");
  return errors;
}
export function vmoAt(a: EnvelopeAircraft, altitudeFt: number) {
  if (a.model === "Concorde") {
    if (altitudeFt < 5000) return 300 + (100 * altitudeFt) / 5000;
    return 400 + 130 * clamp((altitudeFt - 32000) / 11000, 0, 1);
  }
  if (a.lowVmoKcas === null || a.lowVmoTopFt <= 0) return a.vmoKcas;
  if (a.model.startsWith("ERJ")) {
    if (altitudeFt <= 8000) return a.lowVmoKcas;
    if (altitudeFt < 10000)
      return (
        a.lowVmoKcas + ((a.vmoKcas - a.lowVmoKcas) * (altitudeFt - 8000)) / 2000
      );
    return a.vmoKcas;
  }
  return altitudeFt <= a.lowVmoTopFt ? a.lowVmoKcas : a.vmoKcas;
}
export function envelopeBounds(
  a: EnvelopeAircraft,
  s: EnvelopeSettings,
  altitudeFt: number,
) {
  const at = standardAtmosphere(altitudeFt * U.ft);
  const weight = a.mtowKg * s.weightFraction * U.g;
  const landingFraction = 1 - clamp(altitudeFt / s.transitionFt, 0, 1);
  const cl = s.clMaxClean + (s.clMaxLanding - s.clMaxClean) * landingFraction;
  const clean = Math.sqrt(
    (2 * weight) / (AIR.gamma * at.pressurePa * a.wingAreaM2 * s.clMaxClean),
  );
  let low = Math.sqrt(
    (2 * weight) / (AIR.gamma * at.pressurePa * a.wingAreaM2 * cl),
  );
  const limit = vmoAt(a, altitudeFt);
  const speedMach =
    a.basis === "TAS"
      ? (limit * U.knot) /
        Math.sqrt(
          AIR.gamma * AIR.r * Math.max(1, at.temperatureK + s.isaOffsetC),
        )
      : a.basis === "EAS"
        ? limit * U.knot * Math.sqrt(1.225 / (AIR.gamma * at.pressurePa))
        : machFromCas(limit, at.pressurePa);
  let high = Math.min(speedMach, a.mmo ?? 0.999);
  if (s.flapLimitKcas)
    high = Math.min(high, machFromCas(s.flapLimitKcas, at.pressurePa));
  if (a.model === "Concorde") {
    const satK = Math.max(1, at.temperatureK + s.isaOffsetC);
    const thermalMach = Math.sqrt(Math.max(0, 5 * (400.15 / satK - 1)));
    high = Math.min(high, thermalMach);
    // Approximate the VLA transition using the 250 and 300 kt references.
    const floorCas =
      250 * clamp(altitudeFt / 10000, 0, 1) +
      50 * clamp((altitudeFt - 41000) / 4000, 0, 1);
    low = Math.max(low, machFromCas(floorCas, at.pressurePa));
  }
  return {
    low,
    high,
    clean: Math.max(low, clean),
    feasible: altitudeFt >= 0 && altitudeFt <= a.ceilingFt && low <= high,
  };
}
export function insideEnvelope(
  a: EnvelopeAircraft,
  s: EnvelopeSettings,
  point: Pick<AirDataPoint, "mach" | "pressureAltitude">,
) {
  if (point.pressureAltitude < 0 || point.pressureAltitude > a.ceilingFt)
    return false;
  const b = envelopeBounds(a, s, point.pressureAltitude);
  return (
    b.feasible && point.mach >= b.low - 1e-8 && point.mach <= b.high + 1e-8
  );
}
export function pointAt(
  s: EnvelopeSettings,
  mach: number,
  altitudeFt: number,
  recovery = 1,
) {
  return airDataAt(
    mach,
    altitudeFt,
    standardAtmosphere(altitudeFt * U.ft).temperatureK - 273.15 + s.isaOffsetC,
    recovery,
  );
}
// Mach and pressure altitude are canonical. The plotted speed is evaluated
// independently at each altitude, including on curved test boundaries.
export function axisSpeed(s: EnvelopeSettings, point: PlotPoint) {
  if (s.speedAxis === "mach") return point.mach;
  const known = point[s.speedAxis];
  if (known !== undefined) return known;
  const at = standardAtmosphere(point.altitudeFt * U.ft);
  return s.speedAxis === "kcas"
    ? casFromMach(point.mach, at.pressurePa)
    : (point.mach *
        Math.sqrt(
          AIR.gamma * AIR.r * Math.max(1, at.temperatureK + s.isaOffsetC),
        )) /
        U.knot;
}
export function axisMach(
  s: EnvelopeSettings,
  value: number,
  altitudeFt: number,
) {
  if (s.speedAxis === "mach") return value;
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    !Number.isFinite(altitudeFt) ||
    altitudeFt * U.ft < -5000 ||
    altitudeFt * U.ft > 32000
  )
    return NaN;
  const at = standardAtmosphere(altitudeFt * U.ft);
  return s.speedAxis === "kcas"
    ? machFromCas(value, at.pressurePa)
    : (value * U.knot) /
        Math.sqrt(
          AIR.gamma * AIR.r * Math.max(1, at.temperatureK + s.isaOffsetC),
        );
}
export interface PlotPoint {
  kcas?: number;
  ktas?: number;
  mach: number;
  altitudeFt: number;
  name?: string;
}
export interface FlightProfile {
  name: string;
  kind: "climb" | "arrival";
  level: "Minimum" | "Medium" | "Maximum";
  points: PlotPoint[];
  color: string;
  dashed?: string;
}
export function envelopeOutline(a: EnvelopeAircraft, s: EnvelopeSettings) {
  const lower: PlotPoint[] = [],
    upper: PlotPoint[] = [],
    clean: PlotPoint[] = [];
  const altitudes = [
    ...new Set([
      0,
      s.transitionFt,
      a.lowVmoTopFt,
      ...(a.model === "Concorde" ? [10000, 32000, 41000, 43000, 45000] : []),
      a.model.startsWith("ERJ") ? 10000 : 0,
      ...Array.from({ length: 161 }, (_, i) => (a.ceilingFt * i) / 160),
    ]),
  ]
    .filter((h) => h >= 0 && h <= a.ceilingFt)
    .sort((x, y) => x - y);
  for (const h of altitudes) {
    const b = envelopeBounds(a, s, h);
    if (!b.feasible) continue;
    lower.push({ mach: b.low, altitudeFt: h });
    upper.push({ mach: b.high, altitudeFt: h });
    if (b.clean <= b.high) clean.push({ mach: b.clean, altitudeFt: h });
  }
  return { polygon: [...lower, ...[...upper].reverse()], lower, upper, clean };
}
function boundMach(
  a: EnvelopeAircraft,
  s: EnvelopeSettings,
  h: number,
  mach: number,
) {
  const b = envelopeBounds(a, s, h),
    margin = Math.min(0.008, (b.high - b.low) * 0.08);
  return clamp(mach, b.low + margin, b.high - margin);
}
export function referenceCeiling(a: EnvelopeAircraft, s: EnvelopeSettings) {
  return envelopeOutline(a, s).upper.at(-1)?.altitudeFt ?? 0;
}
// OpenAP WRAP flight observations: constant-CAS leg (m/s), constant-Mach leg.
// The 737NG uses its documented planning schedule instead. See docs/DESCENT.md.
const observedDescent: Readonly<Record<string, [number, number]>> = {
  A319: [145, 0.76],
  A320: [144, 0.77],
  A321: [150, 0.77],
  A332: [152, 0.81],
  A333: [150, 0.81],
  A343: [154, 0.81],
  A388: [154, 0.83],
  B744: [152, 0.83],
  B752: [151, 0.79],
  B763: [151, 0.79],
  B77W: [156, 0.82],
  B788: [153, 0.84],
  B789: [154, 0.84],
  E190: [148, 0.77],
};
export function arrivalSchedule(a: EnvelopeAircraft) {
  if (a.scheduleSource === "B737_SCHEDULE") return { cas: 280, mach: 0.78 };
  const observed = observedDescent[a.code ?? a.model];
  if (observed) return { cas: observed[0] / U.knot, mach: observed[1] };
  if (a.model === "Concorde") return { cas: 330, mach: 2 };
  if (a.family === "Piston" || a.family === "Turboprop") {
    return { cas: a.descentCas ?? a.vmoKcas * 0.78, mach: a.mmo ?? 0.999 };
  }
  if (a.model.startsWith("ERJ")) return { cas: 270, mach: 0.74 };
  return {
    cas:
      a.descentCas ??
      Math.min(a.family === "Widebody" ? 310 : 290, 0.85 * a.vmoKcas),
    mach: a.cruiseMach ?? a.climbMach,
  };
}
export function flightProfiles(
  a: EnvelopeAircraft,
  s: EnvelopeSettings,
): FlightProfile[] {
  if (validateEnvelope(s).length) return [];
  const top = Math.min(referenceCeiling(a, s), s.cruiseAltitudeFt);
  const levels = [
    { name: "Minimum" as const, delta: -1, dashed: "4 4" },
    { name: "Medium" as const, delta: 0, dashed: undefined },
    { name: "Maximum" as const, delta: 1, dashed: "10 4" },
  ];
  const out: FlightProfile[] = [];
  const baseBounds = envelopeBounds(a, s, 0);
  const basePressure = standardAtmosphere(0).pressurePa;
  const vref = casFromMach(baseBounds.low, basePressure) * 1.3;
  const arrival = arrivalSchedule(a);
  const initialClimb = casFromMach(baseBounds.clean, basePressure) * 1.12;
  for (const kind of ["climb", "arrival"] as const)
    for (const level of levels) {
      const points: PlotPoint[] = [];
      for (let i = 0; i <= 100; i++) {
        const h = (top * i) / 100,
          p = standardAtmosphere(h * U.ft).pressurePa;
        const target =
          (kind === "arrival" ? arrival.cas : a.climbCas) +
          level.delta *
            (a.family === "Piston" ? 10 : a.family === "Turboprop" ? 15 : 25);
        const lowCap = Math.min(250, target);
        let cas: number;
        if (kind === "climb")
          cas =
            h < 10000
              ? initialClimb + (lowCap - initialClimb) * clamp(h / 10000, 0, 1)
              : lowCap + (target - lowCap) * clamp((h - 10000) / 2000, 0, 1);
        else {
          const approach = vref * (1 + level.delta * 0.06);
          const terminal =
            a.family === "Piston"
              ? 3000
              : a.family === "Turboprop"
                ? 5000
                : 10000;
          const capped = Math.max(approach, lowCap);
          cas =
            approach +
            (capped - approach) * clamp(h / terminal, 0, 1) +
            (target - lowCap) * clamp((h - 10000) / 2000, 0, 1);
        }
        if (a.model === "Concorde" && h >= 10000) {
          const departure = 250 + 150 * clamp((h - 10000) / 5000, 0, 1);
          const climb = Math.min(
            departure + 130 * clamp((h - 32000) / 11000, 0, 1),
            vmoAt(a, h),
          );
          const descent = 250 + 80 * clamp((h - 10000) / 5000, 0, 1);
          cas =
            kind === "climb"
              ? climb - (1 - level.delta) * 15
              : descent + level.delta * 20;
        }
        const machLimit =
          (kind === "arrival" ? arrival.mach : a.climbMach) +
          level.delta * (a.family === "Piston" ? 0.025 : 0.035);
        const mach = boundMach(
          a,
          s,
          h,
          Math.min(machFromCas(Math.max(1, cas), p), machLimit),
        );
        if (envelopeBounds(a, s, h).feasible)
          points.push({ mach, altitudeFt: h });
      }
      out.push({
        name: `${kind === "climb" ? "Climb" : "Arrival + approach"} · ${level.name.toLowerCase()}`,
        kind,
        level: level.name,
        points: kind === "arrival" ? [...points].reverse() : points,
        color: kind === "climb" ? "var(--climb-line)" : "var(--arrival-line)",
        dashed: level.dashed,
      });
    }
  return out;
}
export function cruisePoints(
  a: EnvelopeAircraft,
  s: EnvelopeSettings,
): PlotPoint[] {
  const available = referenceCeiling(a, s);
  if (available <= 0) return [];
  const ceiling = Math.min(available, s.cruiseAltitudeFt);
  const normalMach =
    a.cruiseMach ??
    (a.family === "Piston"
      ? 0.35
      : a.make === "Gulfstream"
        ? ["G280", "G450", "G550"].includes(a.model)
          ? 0.8
          : 0.85
        : a.make === "Cessna"
          ? (a.mmo ?? 0.75) - 0.02
          : a.model.startsWith("ERJ")
            ? a.variant === "XR"
              ? 0.78
              : 0.74
            : 0.78);
  const targets =
    a.model === "Concorde"
      ? [
          {
            name: "Subsonic Cruise",
            alt: Math.min(1, 28000 / ceiling),
            mach: 0.95,
          },
          {
            name: "Acceleration",
            alt: Math.min(1, 41000 / ceiling),
            mach: 1.45,
          },
          { name: "Early Cruise", alt: 0.92, mach: 1.95 },
          { name: "Mach 2 Cruise", alt: 1, mach: 2 },
          {
            name: "High-Altitude Cruise",
            alt: available / ceiling,
            mach: 2.02,
          },
        ]
      : [
          { name: "Economy Cruise", alt: 0.75, mach: normalMach - 0.07 },
          { name: "Typical Cruise", alt: 1, mach: normalMach },
          { name: "High-Speed Cruise", alt: 0.9, mach: normalMach + 0.05 },
          {
            name: "High-Altitude Cruise",
            alt: Math.min(1.1, available / ceiling),
            mach: normalMach - 0.02,
          },
          { name: "Low-Altitude Transit", alt: 0.28, mach: normalMach },
        ];
  return targets.map((spec) => {
    const h = Math.min(available, Math.round((ceiling * spec.alt) / 500) * 500);
    return {
      name: spec.name,
      altitudeFt: h,
      mach: boundMach(a, s, h, spec.mach),
    };
  });
}
