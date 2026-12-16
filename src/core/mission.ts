import { atmosphereAt } from "./atmosphere";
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
    destination = departure + s.destinationDeltaM;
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
    const end = atmosphereAt(s.atmosphere, destination);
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
      let lo = margin / Math.sqrt(cruiseAt.densityRatio),
        hi =
          0.98 *
          Math.min(
            modelSpeedBound(cruiseAt),
            speedLimit(a, end),
            speedLimit(a, cruiseAt),
          );
      for (let i = 0; i < 32 && hi > lo; i++) {
        const v = (lo + hi) / 2;
        if (dragPower(v) < target) lo = v;
        else hi = v;
      }
      next.descentSpeedMs = lo;
    }
    if (s.autoDescentFuel) {
      const required = (dragPower(next.descentSpeedMs) - gravity) / eta / count;
      const floor = e.kind === "turboprop" ? 0 : 0.08 * e.ratedPowerW;
      next.descentFuelM3s =
        count * fuelFlow(clamp(required, floor, available), e, installed);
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
  const destinationM = s.atmosphere.fieldElevationM + s.destinationDeltaM;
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
  const descentGroundSpeed =
    Math.sqrt(s.descentSpeedMs ** 2 - s.descentRateMs ** 2) + s.windMs;
  if (destinationM < s.altitudeM && !(descentGroundSpeed > 0))
    return {
      points,
      error: "Check descent speed, rate and wind for forward progress.",
      summary: null,
    };
  if (
    destinationM < s.altitudeM &&
    (s.descentSpeedMs * Math.sqrt(at.densityRatio) <
      1.2 * stallEAS(initial.massKg - burn * s.fuelDensityKgM3, a, model) ||
      s.descentSpeedMs >
        Math.min(
          speedLimit(a, at),
          speedLimit(a, atmosphereAt(s.atmosphere, destinationM)),
          modelSpeedBound(at),
        ))
  )
    return {
      points,
      error: "Descent TAS is outside the modeled speed limits.",
      summary: null,
    };
  const descentSeconds = (s.altitudeM - destinationM) / s.descentRateMs;
  const descentDistance = descentSeconds
    ? descentGroundSpeed * descentSeconds
    : 0;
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
  const descentSteps = Math.max(
    1,
    Math.ceil((s.altitudeM - destinationM) / (500 * U.ft)),
  );
  for (let i = 1; i <= descentSteps; i++) {
    time += descentSeconds / descentSteps;
    distance += descentDistance / descentSteps;
    burn += (s.descentFuelM3s * descentSeconds) / descentSteps;
    if (burn >= s.fuelM3)
      return {
        points,
        error: "Loaded fuel is insufficient for the descent.",
        summary: null,
      };
    const last = i === descentSteps;
    addPoint(
      last
        ? destinationM
        : s.altitudeM - ((s.altitudeM - destinationM) * i) / descentSteps,
      last ? "Arrival" : "Descent",
      s.descentSpeedMs,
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
