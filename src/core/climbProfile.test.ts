import { expect, it } from "vitest";
import { climbProfile } from "./climbProfile";
import type { ProfilePoint } from "./mission";
function point(
  phase: string,
  altitudeM: number,
  timeSeconds: number,
): ProfilePoint {
  return {
    phase,
    altitudeM,
    timeSeconds,
    tasMs: 40,
    massKg: 700,
    distanceM: 40 * timeSeconds,
    fuelBurnM3: 0.001 + timeSeconds * 0.00001,
  };
}
const departure = point("Departure", 100, 0);
const climb = [departure, point("Climb", 250, 30), point("Climb", 310, 50)];
it("uses mission intervals for a partial last step, excluding other phases and taxi fuel", () => {
  const trace = climbProfile([
    ...climb,
    point("Cruise", 310, 50),
    point("Cruise", 310, 600),
    point("Descent", 310, 600),
    point("Arrival", 100, 670),
  ])!;
  expect(trace.end).toBe(climb[2]);
  expect(trace.legs.map((leg) => leg.rateMs)).toEqual([5, 3]);
  expect(trace.inspect("altitudeM", 100).fuelM3).toBe(0);
  expect(trace.inspect("timeSeconds", 40)).toEqual(
    trace.inspect("altitudeM", 280),
  );
  expect(trace.inspect("timeSeconds", 40).distanceM).toBe(1600);
  expect(trace.inspect("altitudeM", 280).fuelM3).toBeCloseTo(0.0004, 10);
  expect(trace.inspect("altitudeM", 310).rateMs).toBe(3);
});
it("does not invent a climb at zero height or after a failed departure", () => {
  expect(climbProfile([])).toBeNull();
  expect(climbProfile([departure])).toBeNull();
  expect(climbProfile([departure, point("Cruise", 100, 0)])).toBeNull();
});
