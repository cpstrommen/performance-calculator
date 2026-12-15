import { atmosphereAt, tasToCas } from "../core/atmosphere";
import type { ProfilePoint } from "../core/mission";
import type { Atmosphere, Scenario } from "../core/types";
import { U } from "../core/units";
import { altitudeForPressure, fluxUnit, standardAtmosphere } from "./airdata";
import type { AirDataPoint } from "./airdata";
import type { PlotPoint } from "./envelope";

export interface TripPoint extends PlotPoint {
  phase: string;
}

export function scenarioPoint(
  at: Atmosphere,
  speedMs: number,
  recovery: number,
): AirDataPoint {
  // Use the same moist-air density and speed of sound as the performance solution.
  const mach = speedMs / at.soundSpeed;
  return {
    pressureAltitude: altitudeForPressure(at.pressurePa) / U.ft,
    densityAltitude: at.densityAltitudeM / U.ft,
    pressurePa: at.pressurePa,
    density: at.density,
    mach,
    ktas: speedMs / U.knot,
    kcas: tasToCas(speedMs, at) / U.knot,
    sat: at.temperatureK - 273.15,
    tat: at.temperatureK * (1 + 0.2 * recovery * mach * mach) - 273.15,
    recovery,
    massFlux: (at.density * speedMs) / fluxUnit,
  };
}
export function tripTrace(s: Scenario, points: ProfilePoint[]): TripPoint[] {
  return points.map((p) => {
    const at = atmosphereAt(s.atmosphere, p.altitudeM);
    return {
      mach: p.tasMs / at.soundSpeed,
      kcas: tasToCas(p.tasMs, at) / U.knot,
      ktas: p.tasMs / U.knot,
      altitudeFt: altitudeForPressure(at.pressurePa) / U.ft,
      phase: p.phase,
    };
  });
}
export function temperatureOffset(point: AirDataPoint) {
  return (
    point.sat -
    (standardAtmosphere(point.pressureAltitude * U.ft).temperatureK - 273.15)
  );
}
