import { atmosphereAt, windAt } from "./atmosphere";
import {
  climbPower,
  modelSpeedBound,
  requiredPower,
  speedLimit,
  stallEAS,
  fuelFlow,
  type analyze,
} from "./performance";
import { propellers } from "./propeller";
import type { Setup } from "./runway";
import { U } from "./units";
export type PropState = "Feathered" | "Stopped" | "Windmilling";
export interface Failure {
  state: PropState;
  rudderCd: number;
  windmill: number;
  thrustArm: number;
  controlSpeed: number;
  rudderMoment: number;
  power: number;
}
export function failedArea({ s }: Setup, controls: Failure) {
  const p = propellers.find((p) => p.id === s.propellerId)!;
  const bladeArea = p.blades * 0.5 * p.chordRatio * s.propDiameterM ** 2;
  return controls.state === "Windmilling"
    ? controls.windmill
    : bladeArea * (controls.state === "Stopped" ? 0.8 : 0.1);
}
export function twinPoint(
  job: Setup,
  model: NonNullable<ReturnType<typeof analyze>["result"]>["model"],
  mass: number,
  height: number,
  controls: Failure,
) {
  const { a, s, stock, engine } = job;
  if (
    a.engineCount !== 2 ||
    engine.kind === "jet" ||
    s.manualPowerW !== null ||
    s.manualFuelM3s !== null
  )
    return null;
  if (!(
    controls.power > 0 &&
    controls.power <= 1 &&
    controls.rudderCd >= 0 &&
    (controls.state !== "Windmilling" || controls.windmill >= 0) &&
    (Number.isNaN(controls.controlSpeed) || controls.controlSpeed >= 0)
  ))
    return null;
  let at;
  try {
    at = atmosphereAt(s.atmosphere, height);
  } catch {
    return null;
  }
  const stall = stallEAS(mass, a, model) / Math.sqrt(at.densityRatio);
  const limit = Math.min(
    speedLimit(a, at, s),
    modelSpeedBound(at),
    Math.max(3 * stall, 130 * U.knot),
  );
  const floor = 1.2 * stall;
  const minControl = (controls.controlSpeed || 0) / Math.sqrt(at.densityRatio);
  const propArea = failedArea(job, controls);
  const area = propArea + a.wingAreaM2 * controls.rudderCd;
  let both = -Infinity,
    oei = -Infinity,
    speed = 0,
    thrust = 0,
    flow = 0;
  for (let i = 0; i <= 70 && floor < limit; i++) {
    const v = floor + (i / 70) * (limit - floor);
    const prop = climbPower(a, engine, at, s, v, stock);
    if (!prop) continue;
    const required = requiredPower(v, mass, a, model, at, 1);
    both = Math.max(both, (prop.usefulW - required) / (mass * U.g));
    if (v < minControl) continue;
    const remaining =
      controls.power === 1
        ? prop
        : climbPower(a, engine, at, s, v, stock, controls.power)!;
    const one = remaining.usefulW * 0.5;
    const drag = 0.5 * at.density * v * v * area;
    const rate = (one - required - drag * v) / (mass * U.g);
    if (rate > oei) {
      oei = rate;
      speed = v;
      // The trim drag penalty acts on the airframe, not on the failed propeller.
      thrust = remaining.propellerThrustN + 0.5 * at.density * v * v * propArea;
      flow = fuelFlow(remaining.powerW * 0.5, engine, s, true);
    }
  }
  if (!Number.isFinite(oei)) return null;
  return {
    height,
    both,
    oei,
    speed,
    gradient: oei / Math.sqrt(speed ** 2 - oei ** 2),
    moment: controls.thrustArm >= 0 ? thrust * controls.thrustArm : NaN,
    flow,
    area,
  };
}
export type TwinPoint = NonNullable<ReturnType<typeof twinPoint>>;
export function crossing(rows: (TwinPoint | null)[], target: number) {
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1],
      b = rows[i];
    if (a && b && a.oei >= target && b.oei < target)
      return (
        a.height + ((b.height - a.height) * (a.oei - target)) / (a.oei - b.oei)
      );
  }
  return null;
}

// Integrate only the descending branch. Near equilibrium the ideal time to
// reach the static crossing can diverge, so report the finite stopping rule.
export function driftDown(
  job: Setup,
  r: NonNullable<ReturnType<typeof analyze>["result"]>,
  failure: Failure,
) {
  const { s } = job;
  let height = s.altitudeM,
    elapsed = 0,
    distance = 0,
    burn = 0;
  const points = [{ height, elapsed, distance, burn }];
  let stop = "Two-hour display limit";
  const floor = 0;
  const tolerance = (10 * U.ft) / 60;
  let reserved: number | undefined;
  while (elapsed < 7200) {
    const step = twinPoint(
      job,
      r.model,
      r.load.massKg - burn * s.fuelDensityKgM3,
      height,
      failure,
    );
    if (!step || !(step.flow > 0) || Math.abs(step.oei) >= step.speed) {
      stop = "Outside the OEI model";
      break;
    }
    if (step.oei >= -tolerance) {
      stop =
        step.oei >= 0
          ? "Level flight available"
          : "Within 10 ft/min of level flight";
      break;
    }
    if (height <= floor + 1e-6) {
      stop = "Sea-level display limit";
      break;
    }
    reserved ??= step.flow * s.reserveSeconds;
    const available = s.fuelM3 - reserved - burn;
    if (available <= 1e-10) {
      stop = "Fuel reserve reached";
      break;
    }
    const dt = Math.min(
      60,
      7200 - elapsed,
      (height - floor) / -step.oei,
      (250 * U.ft) / -step.oei,
      available / step.flow,
    );
    const forward =
      Math.sqrt(step.speed ** 2 - step.oei ** 2) + windAt(s, height);
    if (!(forward > 0)) {
      stop = "No forward groundspeed";
      break;
    }
    burn += step.flow * dt;
    elapsed += dt;
    distance += forward * dt;
    height += step.oei * dt;
    points.push({ height, elapsed, distance, burn });
  }
  return { points, stop };
}
