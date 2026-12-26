import { CRUISE_ALTITUDE_MAX_M } from "./displayUnits";
import { loading } from "./loading";
import { powerRequest } from "./propeller";
import {
  planTrip,
  tripDefaults,
  missionRange,
  DESCENT_POWER_LIMIT,
} from "./mission";
import { runway, type Runways, type Setup } from "./runway";
import type { Scenario } from "./types";
import { U } from "./units";

export type Overlay = {
  key: "altitude" | "power" | "reserve" | "wind";
  value: number;
};
export interface PayloadJob extends Setup {
  overlay?: Overlay | null;
  limits: Record<string, number>;
  strips: Runways | null;
}
export type PayloadPoint = {
  stationMasses: Scenario["stationMasses"];
  payload: number;
  fuel: number;
  distance: number;
  remaining: number;
  reserve: number;
  time: number;
  extraDrag: boolean;
  limit: string;
};
export interface PayloadRow {
  payload: number;
  max: PayloadPoint | null;
  minimum: PayloadPoint | null;
  issue: string;
  comparison?: number;
  current: boolean;
}
const sum = (loads: Record<string, number>) =>
  Object.values(loads).reduce((a, b) => a + b, 0);
export function payloadCases({ a, s, limits }: PayloadJob) {
  const variable = a.stations.filter(
    (st) => st.id !== "pilot" && st.id in limits,
  );
  const fixed = { ...s.stationMasses };
  let total = 0;
  for (const st of variable) {
    const max = limits[st.id];
    if (
      !(max >= 0 && Number.isFinite(max)) ||
      max > (st.maxKg ?? a.maxMassKg) + 1e-6
    )
      throw Error("Check variable station limits.");
    fixed[st.id] = 0;
    total += max;
  }
  total = Math.min(
    total,
    Math.max(0, a.maxMassKg - s.emptyMassKg - sum(fixed)),
  );
  const cases = [{ stationMasses: s.stationMasses, current: true }];
  if (!total) {
    if (variable.some((st) => s.stationMasses[st.id] > 0))
      cases.push({ stationMasses: fixed, current: false });
    return cases;
  }
  const full =
    a.maxMassKg -
    s.emptyMassKg -
    sum(fixed) -
    a.fuelCapacityM3 * s.fuelDensityKgM3;
  const values = new Set(Array.from({ length: 9 }, (_, i) => (i * total) / 8));
  if (full > 0 && full < total) values.add(full);
  for (const target of values) {
    const stationMasses = { ...fixed };
    let left = target;
    for (const st of variable) {
      const load = Math.min(left, limits[st.id]);
      stationMasses[st.id] = load;
      left -= load;
    }
    if (
      variable.every(
        (st) => Math.abs(stationMasses[st.id] - s.stationMasses[st.id]) < 1e-6,
      )
    )
      continue;
    cases.push({ stationMasses, current: false });
  }
  return cases;
}

// With a fixed tank arm the CG is arm + constant/mass. Check the ends and
// extrema of its separation from each piecewise-linear CG boundary.
export function fuelPathOK(job: Setup, remaining: number) {
  const { a, s } = job;
  const dry = loading(a, s, 0);
  const k = dry.momentKgM - dry.massKg * a.fuelArmM;
  const lo = dry.massKg + remaining * s.fuelDensityKgM3,
    hi = dry.massKg + s.fuelM3 * s.fuelDensityKgM3;
  const tests = [lo, hi];
  for (let i = 0; i < a.cgEnvelope.length; i++) {
    const p = a.cgEnvelope[i],
      q = a.cgEnvelope[i + 1];
    if (p.massKg > lo && p.massKg < hi) tests.push(p.massKg);
    if (!q) continue;
    for (const key of ["forwardM", "aftM"] as const) {
      const slope = (q[key] - p[key]) / (q.massKg - p.massKg);
      const critical = Math.sqrt(-k / slope);
      if (
        critical > Math.max(lo, p.massKg) &&
        critical < Math.min(hi, q.massKg)
      )
        tests.push(critical);
    }
  }
  return tests.every(
    (m) =>
      loading(a, s, Math.max(0, (m - dry.massKg) / s.fuelDensityKgM3)).inCG,
  );
}
export function payloadRow(
  job: PayloadJob,
  { stationMasses, current }: ReturnType<typeof payloadCases>[number],
): PayloadRow {
  const { a, stock, engine, strips } = job;
  const payload = sum(stationMasses);
  const dry = job.s.emptyMassKg + payload;
  const cap = Math.min(
    a.fuelCapacityM3,
    (a.maxMassKg - dry) / job.s.fuelDensityKgM3,
  );
  const fixed = job.s.missionDistanceM;
  let issue = "Insufficient load allowance for taxi and reserve.";
  const limit = cap < a.fuelCapacityM3 - 1e-8 ? "Weight" : "Tank capacity";
  let max: PayloadPoint | null = null,
    minimum: PayloadPoint | null = null;
  function attempt(
    fuel: number,
    distance: number,
    inverse = false,
  ): PayloadPoint | null {
    const s = tripDefaults(a, stock, engine, {
      ...job.s,
      stationMasses,
      fuelM3: fuel,
      missionDistanceM: distance,
    });
    const load = loading(a, s);
    if (
      load.stationIssues.length ||
      !load.inCG ||
      load.massKg > a.maxMassKg + 0.00001
    ) {
      issue = load.stationIssues[0] ?? (!load.inCG ? "Departure CG" : "Weight");
      return null;
    }
    const t = (inverse ? missionRange : planTrip)(a, stock, engine, s);
    if (!t.summary) {
      issue = t.error ?? "Trip unavailable";
      return null;
    }
    const r = t.summary;
    if (r.excessPower) {
      issue = DESCENT_POWER_LIMIT;
      return null;
    }
    if (!r.reserveMet) {
      issue = "Reserve";
      return null;
    }
    if (!fuelPathOK({ ...job, s }, r.remainingM3)) {
      issue = "CG during fuel burn";
      return null;
    }
    if (strips) {
      for (const end of ["departure", "arrival"] as const) {
        try {
          const mass =
            end === "departure"
              ? load.massKg - s.taxiFuelM3 * s.fuelDensityKgM3
              : r.landing.massKg;
          if (runway({ ...job, s }, end, strips[end], mass).remaining < 0) {
            issue = end === "departure" ? "Departure runway" : "Arrival runway";
            return null;
          }
        } catch (e) {
          issue = (e as Error).message;
          return null;
        }
      }
    }
    return {
      stationMasses,
      payload,
      fuel,
      distance: inverse ? r.distanceM : distance,
      remaining: r.remainingM3,
      reserve: r.reserveM3,
      time: r.timeSeconds,
      extraDrag: r.extraDrag,
      limit,
    };
  }
  if (cap > job.s.taxiFuelM3) {
    // Find every sampled feasible fuel band, including the currently
    // selected fuel quantity. Refine both edges of each band.
    const floor = job.s.taxiFuelM3;
    const grid = new Set(
      Array.from(
        { length: 9 },
        (_, i) => floor + ((cap - floor) * (i + 1)) / 9,
      ),
    );
    if (job.s.fuelM3 > floor && job.s.fuelM3 <= cap) grid.add(job.s.fuelM3);
    let previous = floor,
      previousFit: PayloadPoint | null = null;
    let cause = issue;
    const upperEdges: number[] = [];
    for (const fuel of [...grid].sort((a, b) => a - b)) {
      const fit = attempt(fuel, fixed);
      if (!fit) cause = issue;
      if (Boolean(fit) !== Boolean(previousFit)) {
        let low = previous,
          high = fuel,
          edge = fit ?? previousFit!;
        for (let i = 0; i < 10; i++) {
          const mid = (low + high) / 2;
          const trial = attempt(mid, fixed);
          if (trial) edge = trial;
          if (Boolean(trial) === Boolean(fit)) high = mid;
          else low = mid;
        }
        if (fit && !minimum) minimum = edge;
        if (!fit) upperEdges.push(edge.fuel);
      }
      previous = fuel;
      previousFit = fit;
    }
    // Invert fuel burn for a reserve-limited distance. When an interior
    // CG limit binds first, bracket the last valid landing along the route.
    let constraint = limit;
    for (const fuel of [...grid, ...upperEdges].sort((a, b) => b - a)) {
      const direct = attempt(fuel, 0, true);
      if (direct) {
        if (!max || direct.distance > max.distance)
          max = { ...direct, limit: constraint };
        if (fuel >= cap - 1e-9) break;
      } else if (issue === "CG during fuel burn") {
        let low = 0,
          high = 5000 * U.nm;
        for (let i = 0; i < 17; i++) {
          const d = (low + high) / 2;
          const fit = attempt(fuel, d);
          if (fit) {
            if (!max || fit.distance > max.distance)
              max = { ...fit, limit: "CG during fuel burn" };
            low = d;
          } else if (
            issue.includes("too short") ||
            issue.includes("Arrival runway")
          )
            low = d;
          else high = d;
        }
        if (max) break;
      } else constraint = issue;
    }
    if (!minimum) issue = cause;
  }
  return {
    payload,
    current,
    minimum,
    max,
    issue: minimum
      ? ""
      : max && max.distance < fixed
        ? "Range below route distance"
        : issue,
  };
}

// A range sensitivity curve is a preview. It never replaces the active
// atmosphere, mission or power settings when a base point is applied.
export function overlayJob(job: PayloadJob): PayloadJob | null {
  const { overlay, s } = job;
  if (!overlay) return null;
  const { key, value } = overlay;
  if (!Number.isFinite(value)) throw Error("Enter a comparison value.");
  const next = { ...s };
  if (key === "altitude") {
    if (
      value < Math.max(s.atmosphere.fieldElevationM, s.destinationElevationM) ||
      value > CRUISE_ALTITUDE_MAX_M
    )
      throw Error(
        "Comparison altitude must cover both fields and stay within 30,000 ft.",
      );
    next.altitudeM = value;
  } else if (key === "power") {
    if (
      value < 0.2 ||
      value > 1 ||
      s.manualPowerW !== null ||
      s.manualFuelM3s !== null
    )
      throw Error("Choose 20–100% power without single-point overrides.");
    Object.assign(next, powerRequest(s, value));
  } else if (key === "reserve") {
    if (value < 0 || value > 14400)
      throw Error("Use a comparison reserve between 0 and 240 min.");
    next.reserveSeconds = value;
  } else {
    next.windMs += value;
    next.atmosphere = {
      ...s.atmosphere,
      layers: s.atmosphere.layers?.map((l) => ({
        ...l,
        windMs: l.windMs + value,
      })),
    };
    if (
      [
        next.windMs,
        ...(next.atmosphere.layers ?? []).map((l) => l.windMs),
      ].some((w) => Math.abs(w) > 100 * U.knot)
    )
      throw Error("The shift puts at least one wind outside ±100 kt.");
  }
  return { ...job, s: next, overlay: null };
}
// Refine the highest sampled transition while preserving station order.
// Ignore the current row when it does not follow the allocation rule.
export function refinePayload(job: PayloadJob, rows: PayloadRow[]) {
  const adjustable = job.a.stations.filter(
    (st) => st.id !== "pilot" && st.id in job.limits,
  );
  const variable = (mass: number) => {
    const stationMasses = { ...job.s.stationMasses };
    let left = mass;
    for (const st of adjustable) {
      stationMasses[st.id] = Math.min(job.limits[st.id], Math.max(left, 0));
      left -= stationMasses[st.id];
    }
    return { stationMasses, current: false };
  };
  const fixed = sum(variable(0).stationMasses);
  const samples = rows
    .filter((row) => {
      if (!row.current) return true;
      const loaded = variable(row.payload - fixed).stationMasses;
      return adjustable.every(
        (st) => Math.abs(loaded[st.id] - job.s.stationMasses[st.id]) < 1e-6,
      );
    })
    .sort((a, b) => b.payload - a.payload);
  const index = samples.findIndex((c) => c.minimum);
  if (index <= 0) return null;
  let low = samples[index].payload - fixed,
    high = samples[index - 1].payload - fixed;
  let result: PayloadRow | null = null;
  for (let i = 0; i < 9 && high - low > 0.25 * U.lb; i++) {
    const mid = (low + high) / 2;
    const row = payloadRow(job, variable(mid));
    if (row.minimum) {
      result = row;
      low = mid;
    } else high = mid;
  }
  return result;
}
