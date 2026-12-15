import { atmosphereAt } from "./atmosphere";
import { loading } from "./loading";
import {
  aeroModel,
  climbPower,
  fuelFlow,
  requiredPower,
  solveCruise,
  speedLimit,
  stallEAS,
  validateScenario,
} from "./performance";
import type { Aircraft, Engine, Scenario } from "./types";
import { U } from "./units";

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
  // Descent holds the initial cruise TAS used to budget its ground distance.
  const descentSeconds = (s.altitudeM - destinationM) / s.descentRateMs;
  const descentDistance = groundSpeed * descentSeconds;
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
      cruise.speedMs,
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
