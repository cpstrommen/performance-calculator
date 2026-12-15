import type { Units } from "../core/types";
import { U } from "../core/units";

export const AIR = {
  gamma: 1.4,
  r: 287.05287,
  t0: 288.15,
  p0: 101325,
} as const;
const g = U.g;
const layers = [
  { h: 0, t: 288.15, p: 101325, lapse: -0.0065 },
  { h: 11000, t: 216.65, p: 22632.040095, lapse: 0 },
  { h: 20000, t: 216.65, p: 5474.877424, lapse: 0.001 },
];
export function standardAtmosphere(altitudeM: number) {
  if (!Number.isFinite(altitudeM) || altitudeM < -5000 || altitudeM > 32000)
    throw new Error(
      "Pressure altitude must be between −16,404 and 104,987 ft.",
    );
  const layer =
    altitudeM < 11000 ? layers[0] : altitudeM < 20000 ? layers[1] : layers[2];
  const dh = altitudeM - layer.h;
  const temperatureK = layer.t + layer.lapse * dh;
  const pressurePa =
    layer.lapse === 0
      ? layer.p * Math.exp((-g * dh) / (AIR.r * layer.t))
      : layer.p * (temperatureK / layer.t) ** (-g / (AIR.r * layer.lapse));
  return {
    temperatureK,
    pressurePa,
    density: pressurePa / (AIR.r * temperatureK),
  };
}
export function altitudeForPressure(pressurePa: number) {
  if (!Number.isFinite(pressurePa) || pressurePa <= 0)
    throw new Error("Static pressure must be positive.");
  const layer =
    pressurePa > layers[1].p
      ? layers[0]
      : pressurePa > layers[2].p
        ? layers[1]
        : layers[2];
  return layer.lapse === 0
    ? layer.h - ((AIR.r * layer.t) / g) * Math.log(pressurePa / layer.p)
    : layer.h +
        (layer.t / layer.lapse) *
          ((pressurePa / layer.p) ** ((-AIR.r * layer.lapse) / g) - 1);
}
export function altitudeForDensity(density: number) {
  if (!Number.isFinite(density) || density <= 0)
    throw new Error("Air density must be positive.");
  if (
    density > standardAtmosphere(-5000).density ||
    density < standardAtmosphere(32000).density
  )
    throw new Error("Density altitude is outside the atmosphere model.");
  const rho = (i: number) => layers[i].p / (AIR.r * layers[i].t);
  const i = density > rho(1) ? 0 : density > rho(2) ? 1 : 2;
  const layer = layers[i];
  return layer.lapse === 0
    ? layer.h - ((AIR.r * layer.t) / g) * Math.log(density / rho(i))
    : layer.h +
        (layer.t / layer.lapse) *
          ((density / rho(i)) ** (1 / (-g / (AIR.r * layer.lapse) - 1)) - 1);
}
const a0 = Math.sqrt(AIR.gamma * AIR.r * AIR.t0);
export const maxMach = 3;
export function impactRatio(mach: number) {
  // q_c / p. Above Mach 1 the pitot tube samples total pressure downstream
  // of a normal shock (Rayleigh pitot equation for gamma = 1.4).
  if (mach <= 1) return Math.expm1(3.5 * Math.log1p(0.2 * mach * mach));
  const m2 = mach * mach;
  return (1.2 * m2) ** 3.5 * (6 / (7 * m2 - 1)) ** 2.5 - 1;
}
const sonicRatio = impactRatio(1);
function machFromImpact(ratio: number) {
  if (ratio <= sonicRatio)
    return Math.sqrt(5 * Math.expm1(Math.log1p(ratio) / 3.5));
  let lo = 1,
    hi = 1 + Math.sqrt(ratio);
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (impactRatio(mid) < ratio) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
export function machFromCas(casKt: number, pressurePa: number) {
  return machFromImpact(
    (AIR.p0 * impactRatio((casKt * U.knot) / a0)) / pressurePa,
  );
}
export function casFromMach(mach: number, pressurePa: number) {
  return (
    (a0 * machFromImpact((pressurePa * impactRatio(mach)) / AIR.p0)) / U.knot
  );
}
export const fluxUnit = U.lb / (U.inch * U.inch);
export interface AirDataPoint {
  kcas: number;
  ktas: number;
  mach: number;
  sat: number;
  tat: number;
  pressureAltitude: number;
  densityAltitude: number;
  massFlux: number;
  pressurePa: number;
  density: number;
  recovery: number;
}
export type AirDataKey =
  | "kcas"
  | "ktas"
  | "mach"
  | "sat"
  | "tat"
  | "pressureAltitude"
  | "densityAltitude"
  | "massFlux";
export const airDataFields: {
  key: AirDataKey;
  label: string;
  unit: string;
  scale: number;
  tolerance: number;
}[] = [
  { key: "kcas", label: "KCAS", unit: "kt", scale: 300, tolerance: 0.5 },
  { key: "ktas", label: "KTAS", unit: "kt", scale: 500, tolerance: 0.5 },
  { key: "mach", label: "Mach", unit: "", scale: 1, tolerance: 0.001 },
  { key: "sat", label: "SAT", unit: "°C", scale: 100, tolerance: 0.3 },
  { key: "tat", label: "TAT", unit: "°C", scale: 100, tolerance: 0.3 },
  {
    key: "pressureAltitude",
    label: "Pressure ALT",
    unit: "ft",
    scale: 40000,
    tolerance: 50,
  },
  {
    key: "densityAltitude",
    label: "Density ALT",
    unit: "ft",
    scale: 40000,
    tolerance: 50,
  },
  {
    key: "massFlux",
    label: "Air Mass Flux",
    unit: "lb/(in²·s)",
    scale: 0.5,
    tolerance: 0.0005,
  },
];
export function airDataAt(
  mach: number,
  altitudeFt: number,
  satC?: number,
  recovery = 1,
): AirDataPoint {
  if (!Number.isFinite(altitudeFt))
    throw new Error("Pressure altitude must be finite.");
  if (satC !== undefined && !Number.isFinite(satC))
    throw new Error("SAT must be finite.");
  const isa = standardAtmosphere(altitudeFt * U.ft);
  const temperatureK = satC === undefined ? isa.temperatureK : satC + 273.15;
  if (!Number.isFinite(mach) || mach < 0 || mach > maxMach)
    throw new Error("Mach must be between 0 and 3.");
  if (
    !Number.isFinite(temperatureK) ||
    temperatureK < 150 ||
    temperatureK > 400
  )
    throw new Error("SAT must be between −123.15 and 126.85 °C.");
  if (!Number.isFinite(recovery) || recovery <= 0 || recovery > 1)
    throw new Error(
      "TAT recovery factor must be greater than 0 and at most 1.",
    );
  const density = isa.pressurePa / (AIR.r * temperatureK);
  const tas = mach * Math.sqrt(AIR.gamma * AIR.r * temperatureK);
  return {
    kcas: casFromMach(mach, isa.pressurePa),
    ktas: tas / U.knot,
    mach,
    sat: temperatureK - 273.15,
    tat: temperatureK * (1 + recovery * 0.2 * mach * mach) - 273.15,
    pressureAltitude: altitudeFt,
    densityAltitude: altitudeForDensity(density) / U.ft,
    massFlux: (density * tas) / fluxUnit,
    pressurePa: isa.pressurePa,
    density,
    recovery,
  };
}

type Vector = [number, number, number];
function linearSolve(a: number[][], b: number[]) {
  const m = a.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let pivot = c;
    for (let r = c + 1; r < 3; r++)
      if (Math.abs(m[r][c]) > Math.abs(m[pivot][c])) pivot = r;
    if (Math.abs(m[pivot][c]) < 1e-16) return null;
    [m[c], m[pivot]] = [m[pivot], m[c]];
    const divisor = m[c][c];
    for (let j = c; j < 4; j++) m[c][j] /= divisor;
    for (let r = 0; r < 3; r++)
      if (r !== c) {
        const f = m[r][c];
        for (let j = c; j < 4; j++) m[r][j] -= f * m[c][j];
      }
  }
  return m.map((r) => r[3]) as Vector;
}
function rank(matrix: number[][]) {
  const a = matrix.map((r) => [...r]);
  let row = 0;
  for (let c = 0; c < 3 && row < a.length; c++) {
    let best = row;
    for (let r = row + 1; r < a.length; r++)
      if (Math.abs(a[r][c]) > Math.abs(a[best][c])) best = r;
    if (Math.abs(a[best][c]) < 1e-6) continue;
    [a[best], a[row]] = [a[row], a[best]];
    const divisor = a[row][c];
    for (let j = c; j < 3; j++) a[row][j] /= divisor;
    for (let r = row + 1; r < a.length; r++) {
      const f = a[r][c];
      for (let j = c; j < 3; j++) a[r][j] -= f * a[row][j];
    }
    row++;
  }
  return row;
}
export interface AirDataResult {
  point: AirDataPoint | null;
  status: "solved" | "incomplete" | "conflict" | "invalid" | "ambiguous";
  message: string;
  conflicts: string[];
}
export function solveAirData(
  inputs: Partial<Record<AirDataKey, number>>,
  assumeIsa: boolean,
  recovery = 1,
): AirDataResult {
  const fields = airDataFields.filter((f) => inputs[f.key] !== undefined);
  const fail = (
    status: AirDataResult["status"],
    message: string,
    conflicts: string[] = [],
  ): AirDataResult => ({ point: null, status, message, conflicts });
  if (fields.some((f) => !Number.isFinite(inputs[f.key])))
    return fail("invalid", "Enter finite values in the selected inputs.");
  if (!Number.isFinite(recovery) || recovery <= 0 || recovery > 1)
    return fail(
      "invalid",
      "TAT recovery factor must be greater than 0 and at most 1.",
    );
  for (const f of fields) {
    const n = inputs[f.key]!;
    if (["kcas", "ktas", "mach", "massFlux"].includes(f.key) && n < 0)
      return fail("invalid", `${f.label} cannot be negative.`);
    if (f.key === "mach" && n > maxMach)
      return fail("invalid", "Mach must be between 0 and 3.");
    if (["sat", "tat"].includes(f.key) && n <= -273.15)
      return fail("invalid", `${f.label} must exceed absolute zero.`);
    if (
      ["pressureAltitude", "densityAltitude"].includes(f.key) &&
      (n * U.ft < -5000 || n * U.ft > 32000)
    )
      return fail(
        "invalid",
        `${f.label} is outside the atmosphere model (−16,404 to 104,987 ft).`,
      );
  }
  if (fields.length + Number(assumeIsa) < 3)
    return fail(
      "incomplete",
      assumeIsa
        ? "With ISA selected, enter two independent values, such as Mach and Pressure ALT."
        : "Enter three independent values, such as KCAS, SAT and Pressure ALT.",
    );
  const project = (v: number[]): Vector => [
    Math.max(0, Math.min(maxMach, v[0])),
    Math.max(-5000 / 12000, Math.min(32000 / 12000, v[1])),
    Math.max(150 / 250, Math.min(400 / 250, v[2])),
  ];
  const evaluate = (v: Vector) =>
    airDataAt(v[0], (v[1] * 12000) / U.ft, v[2] * 250 - 273.15, recovery);
  const residual = (v: Vector) => {
    let point: AirDataPoint;
    try {
      point = evaluate(v);
    } catch {
      return Array(fields.length + Number(assumeIsa)).fill(1e5) as number[];
    }
    const out = fields.map((f) => (point[f.key] - inputs[f.key]!) / f.scale);
    if (assumeIsa)
      out.push(
        (point.sat +
          273.15 -
          standardAtmosphere(point.pressureAltitude * U.ft).temperatureK) /
          100,
      );
    return out;
  };
  const jacobian = (v: Vector) => {
    const out = residual(v).map(() => [0, 0, 0]);
    for (let c = 0; c < 3; c++) {
      const plus = [...v] as Vector,
        minus = [...v] as Vector;
      plus[c] += 1e-5;
      minus[c] -= 1e-5;
      const vp = project(plus),
        vm = project(minus),
        delta = vp[c] - vm[c];
      const rp = residual(vp),
        rm = residual(vm);
      for (let i = 0; i < out.length; i++) out[i][c] = (rp[i] - rm[i]) / delta;
    }
    return out;
  };
  const score = (r: number[]) => r.reduce((sum, x) => sum + x * x, 0);
  const knownMach = inputs.mach ?? 0.65;
  const knownAlt =
    (inputs.pressureAltitude ?? inputs.densityAltitude ?? 25000) * U.ft;
  const knownT = (inputs.sat ?? -35) + 273.15;
  const seeds: Vector[] = [
    [knownMach, knownAlt / 12000, knownT / 250],
    ...[0.18, 0.6, 0.92, 2].flatMap((m) =>
      [1000, 11500, 22000, 29000].map(
        (h) =>
          [
            m,
            h / 12000,
            (inputs.sat === undefined
              ? standardAtmosphere(h).temperatureK
              : knownT) / 250,
          ] as Vector,
      ),
    ),
  ];
  const candidates: { v: Vector; error: number; independent: number }[] = [];
  for (const seed of seeds) {
    let v = project(seed),
      r = residual(v),
      error = score(r),
      damping = 1e-3;
    for (let iteration = 0; iteration < 90 && error > 1e-20; iteration++) {
      const j = jacobian(v);
      const normal = Array.from({ length: 3 }, (_, a) =>
        Array.from(
          { length: 3 },
          (_, b) =>
            j.reduce((sum, row) => sum + row[a] * row[b], 0) +
            (a === b ? damping : 0),
        ),
      );
      const gradient = Array.from(
        { length: 3 },
        (_, a) => -j.reduce((sum, row, i) => sum + row[a] * r[i], 0),
      );
      const delta = linearSolve(normal, gradient);
      if (!delta) break;
      const next = project(v.map((n, i) => n + delta[i]));
      const nextR = residual(next),
        nextError = score(nextR);
      if (nextError < error) {
        v = next;
        r = nextR;
        error = nextError;
        damping = Math.max(1e-12, damping / 4);
      } else damping = Math.min(1e12, damping * 8);
      if (damping >= 1e12) break;
    }
    candidates.push({ v, error, independent: rank(jacobian(v)) });
  }
  candidates.sort((a, b) => a.error - b.error);
  const best = candidates[0];
  let point: AirDataPoint;
  try {
    point = evaluate(best.v);
  } catch {
    return fail(
      "invalid",
      "The inputs fall outside the supported atmosphere or speed range.",
    );
  }
  const conflicts = fields
    .filter((f) => Math.abs(point[f.key] - inputs[f.key]!) > f.tolerance)
    .map((f) => f.label);
  if (
    assumeIsa &&
    Math.abs(
      point.sat +
        273.15 -
        standardAtmosphere(point.pressureAltitude * U.ft).temperatureK,
    ) > 0.3
  )
    conflicts.push("ISA");
  if (conflicts.length)
    return fail(
      "conflict",
      `The entered values do not describe one flight condition. Check ${conflicts.join(", ")}.`,
      conflicts,
    );
  if (
    best.independent < 3 ||
    candidates.some((c) => c.error < 1e-12 && c.independent < 3)
  )
    return fail(
      "incomplete",
      "These values are dependent. Add a pressure/density altitude, temperature or independent speed value to fix the remaining state.",
    );
  const alternatives = candidates.filter(
    (c) =>
      c.error < 1e-12 &&
      c.independent === 3 &&
      (Math.abs(c.v[0] - best.v[0]) > 1e-4 ||
        Math.abs(c.v[1] - best.v[1]) > 0.002 ||
        Math.abs(c.v[2] - best.v[2]) > 0.002),
  );
  if (alternatives.length)
    return fail(
      "ambiguous",
      "More than one flight condition fits these inputs. Add Pressure ALT, Mach or another independent value to choose a unique condition.",
    );
  return {
    point,
    status: "solved",
    message: "All values describe the same flight condition.",
    conflicts: [],
  };
}

export interface CalculatorState {
  inputUnits?: Partial<Record<AirDataKey, Units>>;
  values: Partial<Record<AirDataKey, string>>;
  assumeIsa: boolean;
  recovery: number;
}
export const defaultCalculatorState: CalculatorState = {
  values: { mach: "0.78", pressureAltitude: "35000" },
  assumeIsa: true,
  recovery: 1,
};
