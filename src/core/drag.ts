import {
  analyze,
  modelSpeedBound,
  shaftSchedule,
  speedLimit,
  stallEAS,
} from "./performance";
import { flapEffects } from "./flaps";
import { propellerPoint } from "./propeller";
import type { Setup } from "./runway";
import { U } from "./units";

type Result = NonNullable<ReturnType<typeof analyze>["result"]>;
// Configuration deltas modify the zero-lift term. The scenario applies its
// gear and flap terms once, after the override, in aeroModel.
export function dragChange(job: Setup, r: Result, delta: number) {
  const { a, stock, engine, s } = job;
  const gear = s.gearDown ? s.gearDragDelta : 0;
  const cd0Override = r.model.cd0 - gear - flapEffects(s).drag + delta;
  if (!(cd0Override >= 0.005 && cd0Override <= 0.15)) return null;
  const preview = analyze(a, stock, engine, { ...s, cd0Override }).result;
  if (!preview?.point || preview.point.aboveVne || preview.point.aboveVfe)
    return null;
  return {
    cd0Override,
    point: preview.point,
    glide: preview.glide.ratio,
    area: a.wingAreaM2 * delta,
  };
}
export function targetDrag(job: Setup, r: Result, speed: number) {
  const { a, engine, s } = job;
  if (
    s.objective === "range" ||
    s.objective === "endurance" ||
    s.manualPowerW !== null ||
    s.manualFuelM3s !== null
  )
    return null;
  const { at, load, model } = r;
  const schedule = shaftSchedule(engine, at, s);
  if (
    !schedule ||
    !(
      speed >
        (1.1 * stallEAS(load.massKg, a, model)) / Math.sqrt(at.densityRatio) &&
      speed <= Math.min(speedLimit(a, at, s), modelSpeedBound(at))
    )
  )
    return null;
  const { maximum, target, controls } = schedule;
  const force =
    (a.engineCount ?? 1) *
    propellerPoint(
      engine,
      at,
      controls,
      speed,
      target,
      maximum,
      s.objective === "optimized",
    ).thrustN;
  const qS = 0.5 * at.density * a.wingAreaM2 * speed ** 2;
  const cl = (load.massKg * U.g) / qS;
  const delta = force / qS - model.inducedK * cl ** 2 - model.cd0;
  const checked = dragChange(job, r, delta);
  // An equilibrium on the low-speed branch may have a different fast root.
  if (!checked || Math.abs(checked.point.speedMs - speed) > 0.01) return null;
  return { ...checked, delta };
}
