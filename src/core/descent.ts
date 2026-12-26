import { windAt, atmosphereAt, casToTas, tasToCas } from "./atmosphere";
import type { Aircraft, Engine, Scenario } from "./types";
import {
  aeroModel,
  availablePower,
  fuelFlow,
  modelSpeedBound,
  requiredPower,
  speedLimit,
  stallEAS,
} from "./performance";
import { clamp, U } from "./units";

// POH power-on descent speeds in KIAS. Near cruise, use as CAS targets
// in the absence of an installed airspeed calibration (see docs/DESCENT.md).
const powerOnKts: Readonly<Record<string, number>> = {
  "pa28-161": 126,
  "pa28-181": 122,
  "pa28-236": 137,
};
export function descentReference(id: string) {
  return powerOnKts[id];
}

export function descentSchedule(
  a: Aircraft,
  stock: Engine,
  e: Engine,
  s: Scenario,
  massKg: number,
) {
  const height = s.altitudeM - s.destinationElevationM;
  const count = Math.ceil(height / (500 * U.ft));
  if (count <= 0) return [];
  const model = aeroModel(a, stock, s);
  const stall = stallEAS(massKg, a, model);
  const top = atmosphereAt(s.atmosphere, s.altitudeM);
  const cas = s.autoDescentSpeed ? tasToCas(s.descentSpeedMs, top) : 0;
  const terminal = Math.min(cas, 1.3 * stall);
  const terminalHeight = (e.kind === "turboprop" ? 5000 : 3000) * U.ft;
  const samples: { altitudeM: number; tasMs: number }[] = [];
  for (let i = 0; i <= count; i++) {
    const altitudeM =
      i === count
        ? s.destinationElevationM
        : s.altitudeM - (height * i) / count;
    const at = atmosphereAt(s.atmosphere, altitudeM);
    const limit = Math.min(modelSpeedBound(at), speedLimit(a, at, s));
    const minimum = (1.2 * stall) / Math.sqrt(at.densityRatio);
    // A short descent starts at the selected top speed. Only the available
    // fraction of terminal deceleration fits between the two elevations.
    const progress = clamp(
      (Math.min(height, terminalHeight) -
        (altitudeM - s.destinationElevationM)) /
        terminalHeight,
      0,
      1,
    );
    const tasMs = s.autoDescentSpeed
      ? clamp(
          casToTas(cas + (terminal - cas) * progress, at),
          minimum,
          0.98 * limit,
        )
      : s.descentSpeedMs;
    if (tasMs > limit || tasMs < minimum)
      throw new Error("Descent TAS is outside the modeled speed limits.");
    if (!(tasMs > s.descentRateMs))
      throw new Error(
        "Check descent speed, rate and wind for forward progress.",
      );
    samples.push({ altitudeM, tasMs });
  }
  return samples.slice(1).map((end, i) => {
    const start = samples[i];
    const dt = (start.altitudeM - end.altitudeM) / s.descentRateMs;
    const tas = (start.tasMs + end.tasMs) / 2;
    const horizontal = Math.sqrt(tas ** 2 - s.descentRateMs ** 2);
    const distanceM =
      (horizontal + windAt(s, (start.altitudeM + end.altitudeM) / 2)) * dt;
    if (!(distanceM > 0))
      throw new Error(
        "Check descent speed, rate and wind for forward progress.",
      );
    const at = atmosphereAt(
      s.atmosphere,
      (start.altitudeM + end.altitudeM) / 2,
    );
    const engines = a.engineCount ?? 1;
    const available = availablePower(e, at, s) ?? 0;
    const idle = e.kind === "turboprop" ? 0 : 0.08 * e.ratedPowerW;
    const energyRate =
      (end.tasMs ** 2 - start.tasMs ** 2) / (2 * dt) - U.g * s.descentRateMs;
    function fuel(mass: number) {
      const drag = requiredPower(tas, mass, a, model, at, 1, horizontal / tas);
      const power =
        (drag + mass * energyRate) /
        (engines * clamp(s.propEfficiency, 0.4, 0.94));
      const flow = s.autoDescentFuel
        ? engines * fuelFlow(clamp(power, idle, available), e, s)
        : s.descentFuelM3s;
      return {
        volume: flow * dt,
        extraDrag: power < idle,
        excessPower: power > available,
      };
    }
    return { start, end, dt, distanceM, fuel };
  });
}
