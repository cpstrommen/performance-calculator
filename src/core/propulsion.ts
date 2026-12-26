import { atmosphereAt } from "./atmosphere";
import { fuelFlow, manifoldModel, piston, shaftSchedule } from "./performance";
import { activeControls, propellerPoint } from "./propeller";
import type { Atmosphere, Engine, FlightPoint, Scenario } from "./types";
import { U } from "./units";

// Quantities here describe one powerplant. Never multiply torque, disk
// loading or coefficients by engine count for a twin installation.
export function propulsionAt(
  e: Engine,
  s: Scenario,
  at: Atmosphere,
  speedMs: number,
) {
  const schedule = shaftSchedule(e, at, s);
  if (!schedule || !(speedMs >= 0 && Number.isFinite(speedMs))) return null;
  const { target, maximum, controls } = schedule;
  const prop = propellerPoint(
    e,
    at,
    controls,
    speedMs,
    target,
    maximum,
    controls.objective === "optimized",
  );
  const n = prop.rpm / 60,
    d = s.propDiameterM;
  const flow = fuelFlow(prop.powerW, e, s);
  const map =
    piston(e) && s.manualPowerW === null ? manifoldModel(e, at, s) : null;
  const maxAtRPM = map && maximum * map.rpmFactor(prop.rpm);
  return {
    ...prop,
    speedMs,
    maximum,
    target,
    flow,
    shaftRPM: prop.rpm * s.reductionRatio,
    shaftTorqueNm: prop.powerW / (2 * Math.PI * n * s.reductionRatio),
    propTorqueNm: prop.powerW / (2 * Math.PI * n),
    usefulW: prop.thrustN * speedMs,
    diskLoadingPa: prop.thrustN / ((Math.PI * d * d) / 4),
    ct: prop.thrustN / (at.density * n ** 2 * d ** 4),
    cp: prop.powerW / (at.density * n ** 3 * d ** 5),
    effectiveBsfc:
      prop.powerW > 0 ? (flow * s.fuelDensityKgM3) / prop.powerW : null,
    mapPa:
      map && maxAtRPM ? map.limit * Math.min(1, prop.powerW / maxAtRPM) : null,
    mapLimitPa: map?.limit ?? null,
  };
}

// Range and endurance choose a power fraction at cruise. Hold that request
// fixed in the sweeps instead of re-optimizing the airplane at every sample.
export function sweepControls(
  s: Scenario,
  point: FlightPoint | null,
): Scenario {
  return point && (s.objective === "range" || s.objective === "endurance")
    ? { ...s, objective: "selected", powerFraction: point.requestedFraction }
    : activeControls(s);
}

export function altitudeSweep(e: Engine, s: Scenario, upperM: number) {
  if (s.manualPowerW !== null || s.manualFuelM3s !== null || e.kind === "jet")
    return [];
  const lowerM = Math.min(0, s.atmosphere.fieldElevationM);
  const heights = new Set([s.altitudeM, lowerM, upperM]);
  for (let h = 0; h < upperM; h += 500 * U.ft) heights.add(h);
  if (e.criticalAltitudeM !== undefined) heights.add(e.criticalAltitudeM);
  if (e.flatRatingAltitudeM !== undefined) heights.add(e.flatRatingAltitudeM);
  const points = [];
  for (const h of [...heights].sort((a, b) => a - b)) {
    if (h > upperM) continue;
    let at: Atmosphere;
    try {
      at = atmosphereAt(s.atmosphere, h);
    } catch {
      continue;
    } // An extreme weather profile may end below the chart top.
    const schedule = shaftSchedule(e, at, s);
    if (!schedule) continue;
    const { maximum, target } = schedule;
    points.push({
      altitudeM: h,
      maximum,
      target,
      fullFlow: fuelFlow(maximum, e, s),
      targetFlow: fuelFlow(target, e, s),
      mapLimitPa: piston(e) ? manifoldModel(e, at, s).limit : null,
    });
  }
  return points;
}

export function speedSweep(
  e: Engine,
  s: Scenario,
  at: Atmosphere,
  upperMs: number,
  cruiseMs?: number,
) {
  if (s.manualPowerW !== null || s.manualFuelM3s !== null || e.kind === "jet")
    return [];
  const speeds = new Set(
    Array.from({ length: 101 }, (_, i) => (upperMs * i) / 100),
  );
  if (cruiseMs !== undefined && cruiseMs <= upperMs) speeds.add(cruiseMs);
  return [...speeds]
    .sort((a, b) => a - b)
    .flatMap((speed) => {
      const p = propulsionAt(e, s, at, speed);
      return p ? [p] : [];
    });
}
