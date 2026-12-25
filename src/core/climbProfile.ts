import type { ProfilePoint } from "./mission";
import { clamp } from "./units";

// Preserve the mission solver's actual step lengths, including a partial
// last step. Cruise and descent can share the top-of-climb timestamp.
export function climbProfile(points: ProfilePoint[]) {
  const start = points[0];
  if (start?.phase !== "Departure") return null;
  const legs: { from: ProfilePoint; to: ProfilePoint; rateMs: number }[] = [];
  let from = start;
  for (const to of points.slice(1)) {
    if (to.phase !== "Climb") break;
    const dh = to.altitudeM - from.altitudeM,
      dt = to.timeSeconds - from.timeSeconds;
    if (dh > 0 && dt > 0) legs.push({ from, to, rateMs: dh / dt });
    from = to;
  }
  if (!legs.length) return null;
  const end = legs[legs.length - 1].to;
  type Axis = "altitudeM" | "timeSeconds";
  function inspect(axis: Axis, value: number) {
    const leg =
      legs.find(({ to }) => value < to[axis]) ?? legs[legs.length - 1];
    const { from, to, rateMs } = leg;
    const fraction = clamp(
      (value - from[axis]) / (to[axis] - from[axis]),
      0,
      1,
    );
    const between = (key: Axis | "fuelBurnM3" | "distanceM") =>
      from[key] + fraction * (to[key] - from[key]);
    return {
      altitudeM: between("altitudeM"),
      timeSeconds: between("timeSeconds") - start.timeSeconds,
      rateMs,
      fuelM3: between("fuelBurnM3") - start.fuelBurnM3,
      distanceM: between("distanceM") - start.distanceM,
    };
  }
  return { start, end, legs, inspect };
}
