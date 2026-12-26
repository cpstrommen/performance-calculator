import { U } from "./units";
import type { Aircraft, Atmosphere, Scenario } from "./types";
import { polarData } from "./polar";
import {
  availablePower,
  flapSpeed,
  modelSpeedBound,
  requiredPower,
  speedLimit,
  stallEAS,
  type analyze,
} from "./performance";
import { activeControls, propellerPoint } from "./propeller";
import { flapEffects, flapProfile } from "./flaps";
import { atmosphereAt } from "./atmosphere";
import type { Setup } from "./runway";

type Result = NonNullable<ReturnType<typeof analyze>["result"]>;
type Sample = ReturnType<typeof polarData>["rows"][number];
export function turnGeometry(speed: number, n: number) {
  if (!(n >= 1 && speed > 0)) return null;
  const lateral = U.g * Math.sqrt(n * n - 1);
  return {
    rate: ((lateral / speed) * 180) / Math.PI,
    radius: lateral > 0 ? speed ** 2 / lateral : Infinity,
  };
}
export function maneuverPoint(p: Sample, maxN: number, clMax: number) {
  const instant = Math.min(maxN, clMax / p.cl);
  const sustained =
    p.thrust === null
      ? NaN
      : Math.min(
          instant,
          Math.sqrt(Math.max(0, (p.thrust - p.parasite) / p.induced)),
        );
  const ps =
    p.thrust === null
      ? null
      : ((p.thrust - p.drag) * p.speed) / ((p.drag * p.cl) / p.cd);
  return {
    speed: p.speed,
    instant,
    sustained,
    ps,
    now: turnGeometry(p.speed, instant),
    steady: turnGeometry(p.speed, sustained),
  };
}
export function gustFactor(
  a: Aircraft,
  at: Atmosphere,
  mass: number,
  slope: number,
) {
  const chord = a.wingAreaM2 / a.spanM;
  const mu = (2 * mass) / (at.density * a.wingAreaM2 * chord * slope);
  return (0.88 * mu) / (5.3 + mu);
}
export interface Limits {
  positive: number;
  negative: number;
  negativeCL: number;
  slope: number;
  gust: number;
  vc: number;
  vd: number;
  flap: number;
  flapCL: number;
  flapSpeed: number;
}
export function limitDefaults(a: Aircraft, s: Scenario): Limits {
  const ar = a.spanM ** 2 / a.wingAreaM2;
  const selected = flapEffects(s);
  const reference =
    selected.drag > 0 ? selected : flapProfile(a.id).positions.at(-1)!;
  return {
    positive: a.id === "c172s" && selected.drag > 0 ? 3 : 3.8,
    negative: -1.52,
    negativeCL: -0.8,
    slope: (2 * Math.PI * ar) / (ar + 2),
    gust: 50 * U.ft,
    vc: NaN,
    vd: NaN,
    flap: 3,
    flapCL: s.cleanCLMax * reference.lift,
    flapSpeed: (reference.vfeKcas ?? NaN) * U.knot,
  };
}
export function loadDiagram(a: Aircraft, r: Result, l: Limits, s: Scenario) {
  const { at, model, load } = r;
  const wS = (load.massKg * U.g) / a.wingAreaM2;
  const vs = stallEAS(load.massKg, a, model);
  const corner = vs * Math.sqrt(l.positive);
  const kg = gustFactor(a, at, load.massKg, l.slope);
  const vne = speedLimit(a, at) * Math.sqrt(at.densityRatio);
  const vfe = flapSpeed(s, at) * Math.sqrt(at.densityRatio);
  const upper = Math.min(
    vfe,
    l.vd > 0
      ? l.vd
      : Number.isFinite(vne)
        ? vne
        : Math.max(1.25 * corner, vs * 2.5, l.vc || 0),
  );
  const values = new Set(
    Array.from({ length: 101 }, (_, i) => (i / 100) * upper),
  );
  for (const v of [
    vs,
    corner,
    l.vc,
    l.flapSpeed,
    Math.sqrt((2 * wS * l.negative) / (1.225 * l.negativeCL)),
  ])
    if (v > 0 && v <= upper) values.add(v);
  const rows = [...values]
    .sort((a, b) => a - b)
    .map((speed) => {
      const ratio = (0.5 * 1.225 * speed ** 2) / wS;
      const gust =
        l.vc > 0 && l.vd > l.vc && speed > l.vc
          ? l.gust * (1 - (0.5 * (speed - l.vc)) / (l.vd - l.vc))
          : l.gust;
      const delta = (kg * 1.225 * gust * speed * l.slope) / (2 * wS);
      const bottom =
        l.vc > 0 && l.vd > l.vc && speed > l.vc
          ? (l.negative * (l.vd - speed)) / (l.vd - l.vc)
          : l.negative;
      return {
        speed,
        positive: Math.min(ratio * model.clMax, l.positive),
        negative: Math.max(ratio * l.negativeCL, bottom),
        up: 1 + delta,
        down: 1 - delta,
        flap: speed <= l.flapSpeed ? Math.min(l.flap, ratio * l.flapCL) : null,
      };
    });
  return { rows, corner, kg, vne, vfe, upper };
}
export function energyGrid({ a, engine, s }: Setup, r: Result) {
  if (engine.kind === "jet" || s.manualPowerW !== null) return null;
  const controls = activeControls(s);
  const speeds = Array.from(
    { length: 61 },
    (_, i) =>
      (i / 60) *
      Math.min(185, Math.max(60, (r.point?.speedMs ?? r.glide.speedMs) * 1.65)),
  );
  const levels = Array.from({ length: 31 }, (_, i) => i * 1000 * U.ft);
  const mass = r.load.massKg;
  const rows = levels.map((alt) => {
    try {
      const at = atmosphereAt(s.atmosphere, alt);
      const power = availablePower(engine, at, s);
      const low = stallEAS(mass, a, r.model) / Math.sqrt(at.densityRatio);
      const high = Math.min(speedLimit(a, at, s), modelSpeedBound(at));
      return speeds.map((speed) => {
        if (!power || speed < low || speed > high) return null;
        const thrust =
          propellerPoint(engine, at, controls, speed, power, power).thrustN *
          (a.engineCount ?? 1);
        return (
          (thrust * speed - requiredPower(speed, mass, a, r.model, at, 1)) /
          (mass * U.g)
        );
      });
    } catch {
      return speeds.map(() => null);
    }
  });
  return { speeds, levels, rows };
}
export type Grid = NonNullable<ReturnType<typeof energyGrid>>;
// Linear edge intersections. Split each rectangular cell along a fixed
// diagonal so that saddle points remain unambiguous.
export function contours(grid: Grid, target: number) {
  const segments: number[][] = [];
  for (let i = 0; i < grid.rows.length - 1; i++)
    for (let j = 0; j < grid.speeds.length - 1; j++) {
      const corners = [
        [j, i],
        [j + 1, i],
        [j + 1, i + 1],
        [j, i + 1],
      ];
      for (const triangle of [
        [0, 1, 2],
        [2, 3, 0],
      ]) {
        const cross: number[] = [];
        for (let k = 0; k < 3; k++) {
          const [x, y] = corners[triangle[k]],
            [xx, yy] = corners[triangle[(k + 1) % 3]];
          const a = grid.rows[y][x],
            b = grid.rows[yy][xx];
          if (a === null || b === null || a >= target === b >= target) continue;
          const f = (target - a) / (b - a);
          cross.push(x + (xx - x) * f, y + (yy - y) * f);
        }
        if (cross.length === 4) segments.push(cross);
      }
    }
  return segments;
}
