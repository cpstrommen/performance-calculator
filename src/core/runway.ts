import { availableFlaps } from "./flaps";
import tables from "../../data/runway-tables.json";
import { atmosphereAt, dryFieldAtPressure, windAt } from "./atmosphere";
import { loading } from "./loading";
import { flapSpeed, availablePower, aeroModel, stallEAS } from "./performance";
import {
  activeControls,
  propDefaults,
  propellerPoint,
  propellers,
} from "./propeller";
import type { Aircraft, Engine, Scenario } from "./types";
import { U, clamp } from "./units";
export interface Setup {
  a: Aircraft;
  engine: Engine;
  stock: Engine;
  s: Scenario;
}
export type End = "departure" | "arrival";
export type Strip = {
  length: number;
  slope: number;
  grass: boolean;
  obstacle: number;
  heading: number;
  from: number;
  wind: number | null;
  temperature: number | null;
  qnh: number | null;
  margin: number;
  liftFactor: number;
  deltaCd: number;
  friction: number;
  angle: number;
};
export type Runways = Record<End, Strip>;
export const runwayDefaults = (): Runways => {
  const strip = {
    length: 3000 * U.ft,
    slope: 0,
    grass: false,
    obstacle: 50 * U.ft,
    heading: 0,
    from: 0,
    wind: null,
    temperature: null,
    qnh: null,
    margin: 0,
    liftFactor: 1,
    deltaCd: 0.02,
    friction: 0.025,
    angle: 3,
  };
  return {
    departure: { ...strip },
    arrival: { ...strip, friction: 0.35 },
  };
};
type Matrix = (number | null)[][];
type Table = {
  url: string;
  pages: number[];
  takeoffKias: Record<number, number[]>;
  landingKias: number;
  takeoff: Record<number, Matrix>;
  landing: Matrix;
};
const manuals: Record<string, Table> = tables;
export function handbook(id: string) {
  const entry = manuals[id];
  if (!entry) throw Error("No short-field table for this airframe.");
  const weights = Object.keys(entry.takeoff)
    .map(Number)
    .sort((a, b) => a - b);
  return { ...entry, weights, maximum: weights[weights.length - 1] };
}
export function hasStockTable({ a, s, stock, engine }: Setup, end?: End) {
  if (
    !manuals[a.id] ||
    (s.flapPosition !== "auto" &&
      s.flapPosition !==
        (end === "departure" ? "10" : end === "arrival" ? "30" : null)) ||
    stock.id !== engine.id ||
    s.manualPowerW !== null ||
    s.manualFuelM3s !== null ||
    s.appliedSwap ||
    s.cd0Override !== null ||
    s.oswald !== 0.8 ||
    s.propEfficiency !== 0.82
  )
    return false;
  const baseline = propDefaults(
    propellers.find((p) => p.id === a.defaultPropellerId)!,
    stock,
  );
  const stall = a.cleanStallCASMs ?? a.cleanStallEASMs;
  const expectedCL = stall
    ? (2 * a.maxMassKg * U.g) / (1.225 * stall ** 2 * a.wingAreaM2)
    : 1.4;
  const controls = activeControls(s);
  return (
    (Object.keys(baseline) as (keyof typeof baseline)[]).every(
      (k) => controls[k] === baseline[k],
    ) && Math.abs(s.cleanCLMax - expectedCL) < 1e-6
  );
}
// Columns alternate ground roll and 50 ft total.
// Use the lightest tabulated reference that covers a below-table weight.
export function pohDistances(
  end: End,
  lb: number,
  altFt: number,
  c: number,
  headKt: number,
  grass: boolean,
  id = "c172s",
) {
  const { takeoff, landing: landingTable, weights, maximum } = handbook(id);
  if (
    ![lb, altFt, c, headKt].every(Number.isFinite) ||
    lb <= 0 ||
    lb > maximum + 0.00001 ||
    altFt < -0.001 ||
    altFt > 8000.001 ||
    c < -0.0001 ||
    c > 40.0001 ||
    headKt < -10.00001 ||
    headKt > 30.00001
  )
    throw Error(
      `Outside the ${id.toUpperCase()} table or wind limits. Use 0–8,000 ft pressure altitude, 0–40 °C, up to 10 kt tailwind or 30 kt headwind and at most ${maximum} lb.`,
    );
  const landing = end === "arrival";
  const mass = landing ? maximum : clamp(lb, weights[0], maximum);
  const x = clamp(c / 10, 0, 4),
    y = clamp(altFt / 1000, 0, 8);
  const i = Math.min(3, Math.floor(x)),
    j = Math.min(7, Math.floor(y));
  // A missing corner invalidates interpolation only if its weight is nonzero.
  function lerp(a: number | null, b: number | null, t: number) {
    if (t <= 1e-10) return a;
    if (t >= 1 - 1e-10) return b;
    return a === null || b === null ? null : a + (b - a) * t;
  }
  const value = (table: Matrix, k: number) => {
    const row = (r: number) =>
      lerp(table[r][2 * i + k], table[r][2 * i + 2 + k], x - i);
    return lerp(row(j), row(j + 1), y - j);
  };
  const high = weights.find((w) => w >= mass)!;
  const low = weights[Math.max(0, weights.indexOf(high) - 1)];
  function distance(k: number) {
    const result = landing
      ? value(landingTable, k)
      : low === high
        ? value(takeoff[low], k)
        : lerp(
            value(takeoff[low], k),
            value(takeoff[high], k),
            (mass - low) / (high - low),
          );
    if (result === null)
      throw Error(
        "The POH omits a required distance at this altitude and temperature.",
      );
    return result;
  }
  const factor = 1 - headKt * (headKt > 0 ? 0.1 / 9 : 0.1 / 2);
  const extra = grass ? distance(0) * (landing ? 0.45 : 0.15) : 0;
  return {
    roll: (distance(0) + extra) * factor * U.ft,
    total: (distance(1) + extra) * factor * U.ft,
    reference: mass * U.lb,
  };
}
export function runwayConditions(s: Scenario, end: End, strip: Strip) {
  const altitude =
    end === "departure"
      ? s.atmosphere.fieldElevationM
      : s.destinationElevationM;
  const model = atmosphereAt(s.atmosphere, altitude);
  const temperature = strip.temperature ?? model.temperatureK - 273.15;
  const at =
    strip.qnh === null
      ? strip.temperature === null
        ? model
        : dryFieldAtPressure(model.pressurePa, temperature)
      : atmosphereAt(
          {
            ...s.atmosphere,
            fieldElevationM: altitude,
            surfaceTempC: temperature,
            qnhPa: strip.qnh,
            dewPointC: null,
            layers: [],
          },
          altitude,
        );
  const relative = ((strip.from - strip.heading) * Math.PI) / 180;
  const head =
    strip.wind === null
      ? -windAt(s, altitude)
      : strip.wind * Math.cos(relative);
  const cross = strip.wind === null ? null : strip.wind * Math.sin(relative);
  return { head, cross, temperature, at };
}
export function runway(job: Setup, end: End, strip: Strip, mass: number) {
  const { a, s, stock, engine } = job;
  const takeoff = end === "departure";
  const published = hasStockTable(job, end);
  const { head, cross, temperature, at } = runwayConditions(s, end, strip);
  const {
    slope,
    grass,
    friction,
    obstacle,
    liftFactor,
    deltaCd,
    angle,
    margin,
  } = strip;
  if (
    ![
      mass,
      strip.length,
      head,
      slope,
      obstacle,
      margin,
      strip.heading,
      strip.from,
    ].every(Number.isFinite) ||
    mass <= 0 ||
    strip.length <= 0 ||
    Math.abs(slope) > 10 ||
    obstacle < 0 ||
    margin < 0 ||
    strip.heading < 0 ||
    strip.heading > 360 ||
    strip.from < 0 ||
    strip.from > 360 ||
    (strip.wind !== null && strip.wind < 0)
  )
    throw Error(
      "Check runway, wind and loading inputs. Bearings must be 0–360°.",
    );
  let roll: number,
    total: number,
    reference: number | null = null,
    gradient: number | null = null;
  if (published) {
    if (slope !== 0 || Math.abs(obstacle - 50 * U.ft) > 0.001)
      throw Error("POH tables require a level runway and a 50 ft obstacle.");
    const result = pohDistances(
      end,
      mass / U.lb,
      at.pressureAltitudeM / U.ft,
      temperature,
      head / U.knot,
      grass,
      a.id,
    );
    ({ roll, total, reference } = result);
  } else {
    if (
      ![friction, liftFactor, deltaCd, angle].every(Number.isFinite) ||
      friction <= 0 ||
      friction > 1 ||
      deltaCd < 0 ||
      liftFactor <= 0 ||
      angle <= 0 ||
      angle >= 30
    )
      throw Error("Check engineering inputs.");
    if (s.manualPowerW !== null || s.manualFuelM3s !== null)
      throw Error("Clear single-point overrides for runway analysis.");
    const m = aeroModel(a, stock, { ...s, gearDown: false });
    const power = availablePower(engine, at, s);
    if (power === null || engine.kind === "jet")
      throw Error("A shaft power model is required.");
    const weight = mass * U.g;
    // Explicit flap selections already modify the polar. Retain the original
    // landing increments only in automatic mode on flap-equipped aircraft.
    const autoLanding =
      !takeoff && s.flapPosition === "auto" && availableFlaps(a);
    const vs =
      stallEAS(mass, a, m) /
      Math.sqrt(at.densityRatio * liftFactor * (autoLanding ? 1.3 : 1));
    if (vs * (takeoff ? 1.2 : 1.3) > flapSpeed(s, at))
      throw Error("Runway segment exceeds VFE for the selected flap position.");
    const exit = vs * (takeoff ? 1.1 : 1.15) - head;
    if (exit <= 0 || Math.abs(head) > 0.5 * vs)
      throw Error("Wind exceeds the ground model range.");
    const controls = activeControls(s);
    const thrust = (v: number) =>
      propellerPoint(engine, at, controls, v, power, power).thrustN *
      (a.engineCount ?? 1);
    const drag = (qs: number, cl: number) =>
      qs * (m.cd0 + deltaCd + (autoLanding ? 0.05 : 0) + m.inducedK * cl ** 2);
    const gravity = (weight * slope) / 100;
    const mu = friction * (grass ? (takeoff ? 1.7 : 0.75) : 1);
    roll = 0;
    for (let i = 0; i < 80; i++) {
      const ground = (exit * (i + 0.5)) / 80;
      const air = Math.max(0, ground + head);
      const qS = 0.5 * at.density * air ** 2 * a.wingAreaM2;
      const cl = takeoff ? 0.5 : 0.2;
      const resistance =
        drag(qS, cl) + mu * Math.max(0, weight - qS * cl) + gravity;
      const force = takeoff ? thrust(air) - resistance : resistance;
      if (!(force > 0))
        throw Error("Insufficient acceleration or braking at this setting.");
      roll += (mass * ground * exit) / (80 * force);
    }
    const v = vs * (takeoff ? 1.2 : 1.3);
    const qs = 0.5 * at.density * v * v * a.wingAreaM2;
    const excess = (thrust(v) - drag(qs, weight / qs)) * v;
    const rise = takeoff
      ? excess / weight
      : v * Math.sin((angle * Math.PI) / 180);
    const ground = Math.sqrt(v * v - rise * rise) - head;
    if (!(rise > 0 && ground > 0))
      throw Error("No supported airborne segment.");
    gradient = rise / ground;
    // Energy to accelerate after liftoff plus the climb, or an idle approach
    // with a three-second flare allowance before braking.
    total =
      roll +
      (takeoff
        ? (obstacle + (v * v - (1.1 * vs) ** 2) / (2 * U.g)) / gradient
        : obstacle / gradient + 3 * exit);
  }
  const planned = total * (1 + margin / 100);
  return {
    mass,
    published,
    head,
    cross,
    temperature,
    at,
    roll,
    total,
    reference,
    gradient,
    planned,
    remaining: strip.length - planned,
  };
}
export function endMass(job: Setup, end: End, arrival?: number) {
  if (end === "arrival") return arrival;
  const fuel = job.s.fuelM3 - job.s.taxiFuelM3;
  if (fuel < 0) throw Error("Insufficient taxi fuel.");
  return loading(job.a, job.s, fuel).massKg;
}
export function assess(job: Setup, end: End, strip: Strip, arrival?: number) {
  try {
    const mass = endMass(job, end, arrival);
    if (mass === undefined)
      throw Error("A completed trip is required for landing weight.");
    const result = runway(job, end, strip, mass);
    return { result, error: null };
  } catch (e) {
    return { result: null, error: (e as Error).message };
  }
}

// Only report a runway weight bound when the selected configuration brackets
// one. Landing tables at a single reference mass cannot be inverted.
export function runwayWeight(job: Setup, end: End, strip: Strip) {
  const ref = hasStockTable(job, end) ? handbook(job.a.id) : null;
  if (ref && (end === "arrival" || ref.weights.length === 1)) return null;
  let low = ref ? ref.weights[0] * U.lb : job.s.emptyMassKg,
    high = job.a.maxMassKg;
  function fits(m: number) {
    try {
      return runway(job, end, strip, m).remaining >= 0;
    } catch {
      return false;
    }
  }
  if (fits(high)) return high;
  if (!fits(low)) return null;
  for (let i = 0; i < 13; i++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return low;
}
