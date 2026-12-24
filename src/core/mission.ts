import { descentSchedule, descentReference } from "./descent";
import { atmosphereAt, casToTas, tasToCas } from "./atmosphere";
import { loading } from "./loading";
import {
  aeroModel,
  bestClimb,
  modelSpeedBound,
  availablePower,
  climbPower,
  fuelFlow,
  requiredPower,
  solveCruise,
  speedLimit,
  stallEAS,
  validateScenario,
} from "./performance";
import type { Aircraft, Engine, Scenario } from "./types";
import { U, clamp } from "./units";

// Defaults are independent. A manual descent speed still drives automatic flow.
export function tripDefaults(
  a: Aircraft,
  stock: Engine,
  e: Engine,
  s: Scenario,
): Scenario {
  if (
    e.kind === "jet" ||
    (!s.autoClimbSpeed && !s.autoDescentSpeed && !s.autoDescentFuel)
  )
    return s;
  // When an emptied manual field returns to automatic mode, its old
  // contents must not block validation of the inputs used to compute it.
  const next = { ...s };
  if (s.autoClimbSpeed && !(s.climbSpeedEASMs > 0))
    next.climbSpeedEASMs =
      a.cleanStallEASMs ?? a.cleanStallCASMs ?? 50 * U.knot;
  if (s.autoDescentSpeed && !(s.descentSpeedMs > 0))
    next.descentSpeedMs = a.reference?.tasMs ?? 100 * U.knot;
  if (s.autoDescentFuel && !(s.descentFuelM3s >= 0)) next.descentFuelM3s = 0;
  const departure = s.atmosphere.fieldElevationM,
    destination = s.destinationElevationM;
  if (
    destination < -2000 ||
    destination > s.altitudeM ||
    validateScenario(a, next).length
  )
    return next;
  try {
    const m = aeroModel(a, stock, s);
    const mass = loading(a, s, Math.max(0, s.fuelM3 - s.taxiFuelM3)).massKg;
    const cruiseAt = atmosphereAt(s.atmosphere, s.altitudeM);
    const margin = 1.2 * stallEAS(mass, a, m);
    const installed: Scenario = {
      ...s,
      manualPowerW: null,
      manualFuelM3s: null,
    };
    if (s.autoClimbSpeed) {
      const at = atmosphereAt(s.atmosphere, (departure + s.altitudeM) / 2);
      const best = bestClimb(a, e, m, mass, at, installed, stock);
      const upper =
        Math.min(speedLimit(a, cruiseAt), modelSpeedBound(cruiseAt)) *
        Math.sqrt(cruiseAt.densityRatio);
      next.climbSpeedEASMs = Math.max(
        margin + 0.01,
        Math.min(
          upper * 0.98,
          (best?.speedMs ?? 0) * Math.sqrt(at.densityRatio),
        ),
      );
    }
    if (!s.autoDescentSpeed && !s.autoDescentFuel) return next;
    const at = atmosphereAt(s.atmosphere, (destination + s.altitudeM) / 2);

    const count = a.engineCount ?? 1,
      available = availablePower(e, at, installed) ?? 0;
    const cruise = solveCruise(a, e, m, mass, cruiseAt, installed);
    const eta = clamp(
      cruise?.propeller.efficiency ?? s.propEfficiency,
      0.4,
      0.94,
    );
    const gravity = mass * U.g * s.descentRateMs;
    const dragPower = (v: number) => requiredPower(v, mass, a, m, at, 1);
    if (s.autoDescentSpeed) {
      // Split the potential-energy release between higher speed and reduced power.
      const target =
        0.65 * (cruise?.powerW ?? available * count) * eta + 0.5 * gravity;
      let lo = margin / Math.sqrt(at.densityRatio),
        hi = 0.98 * Math.min(modelSpeedBound(at), speedLimit(a, at));
      for (let i = 0; i < 32 && hi > lo; i++) {
        const v = (lo + hi) / 2;
        if (dragPower(v) < target) lo = v;
        else hi = v;
      }
      const reference = e.id === stock.id ? descentReference(a.id) : undefined;
      const targetCas = reference ? reference * U.knot : tasToCas(lo, at);
      // The handbook speed can require more power than is available for
      // this height, weight and requested sink rate. Bound the fast branch
      // at the top, using the same installation efficiency as the legs.
      const useful =
        (availablePower(e, cruiseAt, installed) ?? 0) *
        count *
        clamp(s.propEfficiency, 0.4, 0.94);
      lo = (margin + 0.01) / Math.sqrt(cruiseAt.densityRatio);
      hi = Math.min(
        casToTas(targetCas, cruiseAt),
        0.98 * speedLimit(a, cruiseAt),
        0.98 * modelSpeedBound(cruiseAt),
      );
      // Allow for fuel consumed before descent, reducing available potential energy.
      const emptyFuelMass = loading(a, s, 0).massKg;
      const sustainable = (v: number) =>
        requiredPower(v, mass, a, m, cruiseAt, 1) <=
        useful + emptyFuelMass * U.g * s.descentRateMs;
      if (!sustainable(hi)) {
        for (let i = 0; i < 30 && hi > lo; i++) {
          const v = (lo + hi) / 2;
          if (sustainable(v)) lo = v;
          else hi = v;
        }
      }
      next.descentSpeedMs = Math.max(lo, hi);
    }
    if (s.autoDescentFuel) {
      const legs = descentSchedule(
        a,
        stock,
        e,
        { ...next, manualFuelM3s: null, manualPowerW: null },
        mass,
      );
      let volume = 0,
        seconds = 0;
      for (const leg of legs) {
        volume += leg.fuel(mass - volume * s.fuelDensityKgM3).volume;
        seconds += leg.dt;
      }
      next.descentFuelM3s = seconds > 0 ? volume / seconds : 0;
    }
  } catch {
    // Keep editable fields during invalid intermediate inputs. planTrip reports the cause.
  }
  return next;
}

export interface ProfilePoint {
  altitudeM: number;
  tasMs: number;
  timeSeconds: number;
  distanceM: number;
  fuelBurnM3: number;
  massKg: number;
  phase: string;
}
export function mission(a: Aircraft, stock: Engine, e: Engine, s: Scenario) {
  const points: ProfilePoint[] = [];
  let time = 0,
    distance = 0,
    burn = s.taxiFuelM3;
  const errors = validateScenario(a, s);
  if (errors.length) return { points, error: errors[0], summary: null };
  const destinationM = s.destinationElevationM;
  if (destinationM > s.altitudeM || destinationM < -2000)
    return {
      points,
      error:
        "Destination elevation must be within the atmosphere model and at or below cruise altitude.",
      summary: null,
    };
  // Check the entire temperature profile before accepting a lower destination.
  atmosphereAt(s.atmosphere, destinationM);
  const initial = loading(a, s);
  if (e.kind === "jet")
    return {
      points,
      error: "A thrust-based mission model is required for this engine.",
      summary: null,
    };
  if (s.manualPowerW !== null || s.manualFuelM3s !== null)
    return {
      points,
      error:
        "A single manual operating point cannot be extended across a climb. Use it in the performance view.",
      summary: null,
    };
  if (burn >= s.fuelM3)
    return {
      points,
      error: "Loaded fuel is insufficient for start and taxi.",
      summary: null,
    };
  const model = aeroModel(a, stock, s);
  const addPoint = (altitudeM: number, phase: string, tasMs: number) =>
    points.push({
      altitudeM,
      tasMs,
      timeSeconds: time,
      distanceM: distance,
      fuelBurnM3: burn,
      massKg: initial.massKg - burn * s.fuelDensityKgM3,
      phase,
    });
  const climbTas = (h: number) =>
    s.climbSpeedEASMs / Math.sqrt(atmosphereAt(s.atmosphere, h).densityRatio);
  addPoint(
    s.atmosphere.fieldElevationM,
    "Departure",
    climbTas(s.atmosphere.fieldElevationM),
  );
  for (let h = s.atmosphere.fieldElevationM; h < s.altitudeM; h += 500 * U.ft) {
    const dh = Math.min(500 * U.ft, s.altitudeM - h);
    const at = atmosphereAt(s.atmosphere, h + dh / 2),
      m = initial.massKg - burn * s.fuelDensityKgM3;
    const speed = s.climbSpeedEASMs / Math.sqrt(at.densityRatio);
    if (s.climbSpeedEASMs < 1.2 * stallEAS(m, a, model))
      return {
        points,
        error:
          "The entered climb speed is below the model’s 1.2 × stall margin.",
        summary: null,
      };
    if (speed >= speedLimit(a, at))
      return {
        points,
        error: "The entered climb speed reaches the speed/model limit.",
        summary: null,
      };
    const propulsion = climbPower(a, e, at, s, speed, stock)!;
    const power = propulsion.powerW;
    const rate =
      (propulsion.usefulW - requiredPower(speed, m, a, model, at, 1)) /
      (m * U.g);
    if (rate < (100 * U.ft) / 60)
      return {
        points,
        error: `Climb falls below 100 ft/min near ${Math.round(h / U.ft).toLocaleString()} ft.`,
        summary: null,
      };
    const dt = dh / rate,
      gs = speed + s.windMs;
    if (gs <= 0)
      return {
        points,
        error: "Wind prevents forward progress during climb.",
        summary: null,
      };
    time += dt;
    distance += gs * dt;
    const count = a.engineCount ?? 1;
    burn += count * fuelFlow(power / count, e, s, true) * dt;
    if (burn >= s.fuelM3)
      return {
        points,
        error: "Loaded fuel is exhausted before the end of the climb.",
        summary: null,
      };
    addPoint(h + dh, "Climb", climbTas(h + dh));
  }
  const at = atmosphereAt(s.atmosphere, s.altitudeM);
  const cruise = solveCruise(
    a,
    e,
    model,
    initial.massKg - burn * s.fuelDensityKgM3,
    at,
    s,
  );
  if (!cruise)
    return {
      points,
      error: "No supported cruise equilibrium at the selected altitude.",
      summary: null,
    };
  if (cruise.aboveVne)
    return {
      points,
      error: "Cruise exceeds the VNE reference. Reduce requested power.",
      summary: null,
    };
  const groundSpeed = cruise.speedMs + s.windMs;
  if (groundSpeed <= 0)
    return {
      points,
      error: "Wind prevents forward progress in cruise.",
      summary: null,
    };
  // Fix speeds before solving the distance budget, then use the actual
  // remaining mass for each fuel calculation after cruise.
  let descent;
  try {
    descent = descentSchedule(
      a,
      stock,
      e,
      s,
      initial.massKg - s.taxiFuelM3 * s.fuelDensityKgM3,
    );
  } catch (error) {
    return { points, error: (error as Error).message, summary: null };
  }
  const descentDistance = descent.reduce((sum, leg) => sum + leg.distanceM, 0);
  const cruiseDistance = s.missionDistanceM - distance - descentDistance;
  if (cruiseDistance < 0)
    return {
      points,
      error:
        "The trip is too short for the selected climb and descent profile. Choose a lower cruise altitude.",
      summary: null,
    };
  const cruiseSeconds = cruiseDistance / groundSpeed;
  // Re-solve with changing weight rather than keeping a fixed starting cruise speed for the whole trip.
  const steps = Math.max(1, Math.ceil(cruiseSeconds / 120));
  addPoint(s.altitudeM, "Cruise", cruise.speedMs);
  let covered = 0;
  for (let i = 0; i < steps; i++) {
    const current = solveCruise(
      a,
      e,
      model,
      initial.massKg - burn * s.fuelDensityKgM3,
      at,
      s,
    );
    if (!current)
      return {
        points,
        error: "Cruise leaves the supported model domain.",
        summary: null,
      };
    if (current.aboveVne)
      return {
        points,
        error: "Cruise exceeds the VNE reference. Reduce requested power.",
        summary: null,
      };
    if (current.speedMs + s.windMs <= 0)
      return {
        points,
        error: "Wind prevents forward progress in cruise.",
        summary: null,
      };
    const legM = (cruiseDistance - covered) / (steps - i),
      dt = legM / (current.speedMs + s.windMs);
    time += dt;
    distance += legM;
    covered += legM;
    burn += current.fuelM3s * dt;
    if (burn >= s.fuelM3)
      return {
        points,
        error: "Loaded fuel is insufficient for this mission.",
        summary: null,
      };
    addPoint(s.altitudeM, "Cruise", current.speedMs);
  }
  // Represent the speed change at cruise altitude, without inventing a
  // diagonal acceleration leg in the first altitude interval.
  const topBurn = burn;
  let extraDrag = false,
    excessPower = false;
  if (descent.length) addPoint(s.altitudeM, "Descent", descent[0].start.tasMs);
  else addPoint(destinationM, "Arrival", points.at(-1)!.tasMs);
  for (const leg of descent) {
    const fuel = leg.fuel(initial.massKg - burn * s.fuelDensityKgM3);
    extraDrag ||= fuel.extraDrag;
    excessPower ||= fuel.excessPower;
    time += leg.dt;
    distance += leg.distanceM;
    burn += fuel.volume;
    if (burn >= s.fuelM3)
      return {
        points,
        error: "Loaded fuel is insufficient for the descent.",
        summary: null,
      };
    addPoint(
      leg.end.altitudeM,
      leg.end.altitudeM === destinationM ? "Arrival" : "Descent",
      leg.end.tasMs,
    );
  }
  const reserveM3 = cruise.fuelM3s * s.reserveSeconds;
  const landing = loading(a, s, s.fuelM3 - burn);
  return {
    points,
    error: null,
    summary: {
      timeSeconds: time,
      fuelBurnM3: burn,
      remainingM3: s.fuelM3 - burn,
      descentFuelM3s: descent.length
        ? ((burn - topBurn) * s.descentRateMs) / (s.altitudeM - destinationM)
        : 0,
      extraDrag,
      excessPower,
      reserveM3,
      reserveMet: s.fuelM3 - burn >= reserveM3,
      landing,
      distanceM: distance,
    },
  };
}

export function planTrip(
  a: Aircraft,
  stock: Engine,
  engine: Engine,
  s: Scenario,
) {
  try {
    return mission(a, stock, engine, s);
  } catch (e) {
    return { points: [], summary: null, error: (e as Error).message };
  }
}
