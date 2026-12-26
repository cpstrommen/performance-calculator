import {
  type analyze,
  availablePower,
  speedLimit,
  modelSpeedBound,
  stallEAS,
} from "./performance";
import { activeControls, propellerPoint } from "./propeller";
import type { Aircraft, Engine, Scenario } from "./types";
import { U } from "./units";

export function polarData(
  a: Aircraft,
  e: Engine,
  s: Scenario,
  r: NonNullable<ReturnType<typeof analyze>["result"]>,
) {
  const { model: m, load, at } = r;
  const controls = activeControls(s);
  const weight = load.massKg * U.g;
  const floor = stallEAS(load.massKg, a, m) / Math.sqrt(at.densityRatio);
  const ceiling = Math.min(speedLimit(a, at, s), modelSpeedBound(at));
  const maximum = s.manualPowerW === null ? availablePower(e, at, s) : null;
  function sample(speed: number) {
    const qS = 0.5 * at.density * speed * speed * a.wingAreaM2;
    const cl = weight / qS;
    const cd = m.cd0 + m.inducedK * cl * cl;
    const drag = qS * cd,
      power = drag * speed;
    const thrust =
      maximum === null
        ? null
        : (a.engineCount ?? 1) *
          propellerPoint(e, at, controls, speed, maximum, maximum).thrustN;
    return {
      speed,
      cl,
      cd,
      drag,
      power,
      sink: power / weight,
      parasite: qS * m.cd0,
      induced: qS * m.inducedK * cl * cl,
      thrust,
    };
  }
  const minimum = sample(Math.max(floor, r.glide.speedMs / Math.pow(3, 0.25)));
  const rows =
    ceiling <= floor
      ? []
      : Array.from({ length: 121 }, (_, i) =>
          sample(floor + ((ceiling - floor) * i) / 120),
        );
  return { rows, minimum };
}
