import { fuelPathOK } from "./payload";
import type { Aircraft, Engine, Scenario, LoadingPoint } from "./types";
import { windAt } from "./atmosphere";
import {
  mixtureSettings,
  analyze,
  bestClimb,
  hasMixtureControl,
} from "./performance";
import { propellers, propDefaults, powerRequest } from "./propeller";
import {
  planTrip,
  tripDefaults,
  missionRange,
  DESCENT_POWER_LIMIT,
} from "./mission";

import { U } from "./units";
import { CRUISE_ALTITUDE_MAX_M } from "./displayUnits";

export const goals = {
  nmPerFuel: "Best nm per unit of fuel",
  flow: "Lowest fuel flow",
  speed: "Highest TAS",
  ground: "Highest groundspeed",
  range: "Longest still-air range",
  endurance: "Longest endurance",
  efficiency: "Highest propeller efficiency",
  climb: "Highest climb rate",
  tripRange: "Longest trip with reserve",
  tripTrade: "Balance trip time and fuel",
  tripTime: "Fastest trip",
  tripFuel: "Least trip fuel",
  tripNmPerFuel: "Best trip nm per unit of fuel",
  tripArrival: "Most fuel at arrival",
  tripMargin: "Largest reserve margin",
  tripDeadline: "Least fuel within time limit",
};
export type Goal = keyof typeof goals;
const minimize: Goal[] = [
  "flow",
  "tripTime",
  "tripTrade",
  "tripFuel",
  "tripDeadline",
];
export function score(goal: Goal, value: number) {
  return minimize.includes(goal) ? -value : value;
}
export type Variables = Record<
  "altitude" | "power" | "propeller" | "mixture",
  boolean
>;
export type Search = {
  a: Aircraft;
  stock: Engine;
  engine: Engine;
  s: Scenario;
  vary: Variables;
  goal: Goal;
  deadlineMin: number;
  extraPerMin?: number;
  levels: number[];
  powers: number[];
};
export type Candidate = {
  patch: Partial<Scenario>;
  value: number;
  issue: string | null;
  speed: number;
  wind: number;
  flow: number;
  nmPerFuel: number;
  delivered: number;
  propellerId: string;
  mixture: Scenario["mixture"];
  seconds?: number;
  burn?: number;
  extraDrag?: boolean;
};
export type Cell = {
  altitude: number;
  power: number;
  best: Candidate | null;
  issue: string | null;
};
export type Progress = { row: Cell[] } | { error: string };

// Preserve the active altitude within the sweep. Power columns stay
// on the 5% scale even when the current throttle falls between them.
function samples(start: number, end: number, step: number, active: number) {
  const values = [start];
  for (let next = start + step; next < end - 1e-8; next += step)
    values.push(next);
  if (end - start > 1e-8) values.push(end);
  if (active >= start && active <= end) {
    const i = values.findIndex((n) => Math.abs(n - active) < 1e-8);
    if (i < 0) values.push(active);
    else values[i] = active;
  }
  return values.sort((a, b) => a - b);
}
export function grid(
  s: Scenario,
  current: number,
  vary: Variables,
  low: number,
  high: number,
  step: number,
) {
  if (
    vary.altitude &&
    (![low, high, step].every(Number.isFinite) ||
      low < s.atmosphere.fieldElevationM - 1e-6 ||
      high < low ||
      high > CRUISE_ALTITUDE_MAX_M + 1e-6 ||
      step < 30)
  )
    return null;
  if (!vary.power && !(current >= 0.2 && current <= 1)) return null;
  return {
    levels: vary.altitude
      ? samples(
          Math.max(low, s.atmosphere.fieldElevationM),
          high,
          step,
          s.altitudeM,
        ).reverse()
      : [s.altitudeM],
    powers: vary.power
      ? Array.from({ length: 17 }, (_, i) => (20 + i * 5) / 100)
      : [current],
  };
}
// Center a smaller grid on an inspected point, including at the search edges.
export function refineBand(
  low: number,
  high: number,
  center: number,
  spacing: number,
  metric: boolean,
) {
  const minStep = metric ? 50 : 100 * U.ft;
  const step = minStep * Math.max(1, Math.ceil(spacing / (5 * minStep) - 1e-7));
  const side = (edge: number) =>
    Math.min(5, Math.floor(Math.abs(edge - center) / step + 1e-7));
  const a = side(low),
    b = side(high);
  if (a + b === 0 || step >= spacing - 1e-7) return null;
  return {
    low: Math.max(low, center - a * step),
    high: Math.min(high, center + b * step),
    step,
  };
}
function loadingIssue(load: LoadingPoint) {
  return (
    load.stationIssues[0] ??
    (!load.withinWeight
      ? "Above maximum weight"
      : !load.inCG
        ? "CG outside envelope"
        : null)
  );
}
function evaluate(job: Search, patch: Partial<Scenario>): Candidate | string {
  const { a, stock, engine, s, goal } = job;
  const scenario = { ...s, ...patch };
  const trip = goal.startsWith("trip");
  const next = trip ? tripDefaults(a, stock, engine, scenario) : scenario;
  const { result: r, errors } = analyze(a, stock, engine, next);
  if (!r?.point) return errors[0] ?? "No level-flight solution";
  const p = r.point;
  const ground = p.speedMs + windAt(next, next.altitudeM);
  const nmPerFuel = p.specificRange > 0 ? p.specificRange / U.nm : NaN;
  let issue =
    loadingIssue(r.load) ??
    (p.aboveVfe
      ? "Above VFE"
      : p.aboveVne
        ? "Above speed limit"
        : ground <= 0
          ? "No forward groundspeed"
          : p.cruiseFuelM3 <= 0
            ? "No fuel after reserve"
            : null);
  let value: number,
    seconds: number | undefined,
    burn: number | undefined,
    extraDrag: boolean | undefined;
  switch (goal) {
    case "speed":
      value = p.speedMs;
      break;
    case "ground":
      value = ground;
      break;
    case "flow":
      value = p.fuelM3s;
      break;
    case "nmPerFuel":
      value = nmPerFuel;
      break;
    case "endurance":
      value = p.enduranceSeconds;
      break;
    case "range":
      value = p.stillAirRangeM;
      break;
    case "efficiency":
      value = p.propeller.efficiency;
      break;
    case "climb":
      value =
        bestClimb(a, engine, r.model, r.load.massKg, r.at, next, stock)
          ?.rateMs ?? NaN;
      if (value <= 0) issue ??= "No remaining climb capability";
      break;
    default: {
      const { summary: t, error } = (
        goal === "tripRange" ? missionRange : planTrip
      )(a, stock, engine, next);
      if (!t) return error ?? "Trip unavailable";
      seconds = t.timeSeconds;
      burn = t.fuelBurnM3;
      extraDrag = t.extraDrag;
      if (t.excessPower) issue ??= DESCENT_POWER_LIMIT;
      if (!t.reserveMet) issue ??= "Insufficient arrival reserve";
      if (goal === "tripDeadline" && seconds > job.deadlineMin * 60)
        issue ??= "Exceeds trip time limit";
      issue ??= loadingIssue(t.landing);
      if (!issue && !fuelPathOK({ ...job, s: next }, t.remainingM3))
        issue = "CG outside envelope during trip";
      if (goal === "tripRange") {
        value = t.distanceM;
        break;
      }
      if (goal === "tripTrade") {
        value = burn + (seconds / 60) * (job.extraPerMin ?? 0);
        break;
      }
      value =
        goal === "tripTime"
          ? seconds
          : goal === "tripMargin"
            ? t.remainingM3 - t.reserveM3
            : goal === "tripArrival"
              ? t.remainingM3
              : goal === "tripNmPerFuel"
                ? t.distanceM / (burn * U.nm)
                : burn;
    }
  }
  if (!Number.isFinite(value)) return issue ?? "No solution";
  return {
    patch,
    value,
    issue,
    speed: p.speedMs,
    wind: ground - p.speedMs,
    flow: p.fuelM3s,
    nmPerFuel,
    delivered: p.fraction,
    propellerId: next.propellerId,
    mixture: next.mixture,
    seconds,
    burn,
    extraDrag,
  };
}
export function optimizeRow(job: Search, altitude: number): Cell[] {
  const { vary, s, engine, goal } = job;
  if (s.manualPowerW !== null || s.manualFuelM3s !== null)
    throw new Error("Clear manual shaft power and fuel flow to optimize.");
  const configurations: Partial<Scenario>[] = [{}];
  if (vary.propeller)
    for (const prop of propellers)
      if (prop.id !== s.propellerId)
        configurations.push(propDefaults(prop, engine));
  const mixtures: Partial<Scenario>[] = [{}];
  if (vary.mixture && hasMixtureControl(engine))
    for (const m of ["economy", "power", "rich"] as const)
      if (m !== s.mixture) mixtures.push(mixtureSettings(m));
  return job.powers.map((power) => {
    let best: Candidate | null = null,
      reason: string | null = null;
    for (const config of configurations)
      for (const mix of mixtures) {
        const result = evaluate(job, {
          ...powerRequest(s, power),
          ...config,
          ...mix,
          altitudeM: altitude,
        });
        if (typeof result === "string") {
          reason ??= result;
          continue;
        }
        // Retain a constrained result for inspection only if no eligible solution exists.
        if (
          !best ||
          (best.issue && !result.issue) ||
          (!!best.issue === !!result.issue &&
            score(goal, result.value) > score(goal, best.value))
        )
          best = result;
      }
    return { altitude, power, best, issue: best ? best.issue : reason };
  });
}
export function optimum(cells: Cell[], goal: Goal) {
  return cells.reduce<Cell | null>(
    (best, c) =>
      c.best &&
      !c.issue &&
      (!best?.best || score(goal, c.best.value) > score(goal, best.best.value))
        ? c
        : best,
    null,
  );
}
