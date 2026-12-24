import { describe, it, expect } from "vitest";
import { aircraft, engines, defaultScenario } from "../data";
import { atmosphereAt, tasToCas } from "./atmosphere";
import { mission, tripDefaults } from "./mission";
import { U } from "./units";

describe("fleet trip profiles", () => {
  for (const a of aircraft) {
    const e = engines.find((e) => e.id === a.engineId)!;
    if (e.kind === "jet") continue;
    it(
      a.id + " descends to a nonzero destination with a closed trip budget",
      () => {
        const s = tripDefaults(a, e, e, {
          ...defaultScenario(a),
          missionDistanceM: 80 * U.nm,
          destinationElevationM: 500 * U.ft,
          altitudeM: 4500 * U.ft,
        });
        const trip = mission(a, e, e, s);
        expect(trip.error).toBeNull();
        const points = trip.points.filter(
          (p) => p.phase === "Descent" || p.phase === "Arrival",
        );
        expect(points.length).toBe(9);
        const first = points[0],
          last = points.at(-1)!;
        expect(first.tasMs).toBeCloseTo(s.descentSpeedMs, 5);
        expect(last.altitudeM).toBe(s.destinationElevationM);
        expect(last.timeSeconds - first.timeSeconds).toBeCloseTo(
          (4000 * U.ft) / s.descentRateMs,
          6,
        );
        expect(last.distanceM).toBeCloseTo(s.missionDistanceM, 5);
        expect(trip.summary!.excessPower).toBe(false);
        expect(last.tasMs).toBeLessThan(first.tasMs);
        for (const [index, p] of points.entries()) {
          expect(p.tasMs).toBeGreaterThan(0);
          if (!index) continue;
          const prev = points[index - 1];
          expect(p.distanceM).toBeGreaterThan(prev.distanceM);
          expect(p.altitudeM).toBeLessThan(prev.altitudeM);
          expect(p.massKg).toBeLessThan(prev.massKg);
          expect(p.fuelBurnM3).toBeGreaterThan(prev.fuelBurnM3);
        }
      },
    );
  }
});
it("holds calibrated speed aloft and slows relative to field elevation", () => {
  const a = aircraft.find((a) => a.id === "c172s")!,
    e = engines.find((e) => e.id === a.engineId)!;
  const s = tripDefaults(a, e, e, {
    ...defaultScenario(a),
    destinationElevationM: 2500 * U.ft,
  });
  const trip = mission(a, e, e, s);
  const speeds = trip.points
    .filter((p) => p.phase === "Descent" || p.phase === "Arrival")
    .map((p) => tasToCas(p.tasMs, atmosphereAt(s.atmosphere, p.altitudeM)));
  expect(speeds[5]).toBeCloseTo(speeds[0], 6);
  expect(speeds[6]).toBeLessThan(speeds[5]);
  expect(speeds.at(-1)).toBeLessThan(speeds[6]);
});
it.each([
  ["pa28-181", 122],
  ["pa28-161", 126],
  ["pa28-236", 137],
] as const)(
  "uses the %s reference target where achievable and respects manual fuel",
  (id, speed) => {
    const a = aircraft.find((a) => a.id === id)!,
      e = engines.find((e) => e.id === a.engineId)!;
    const s = tripDefaults(a, e, e, {
      ...defaultScenario(a),
      altitudeM: 4000 * U.ft,
      autoDescentFuel: false,
      descentFuelM3s: (5 * U.gal) / 3600,
    });
    expect(
      tasToCas(s.descentSpeedMs, atmosphereAt(s.atmosphere, s.altitudeM)) /
        U.knot,
    ).toBeCloseTo(speed, 5);
    const trip = mission(a, e, e, s);
    expect(trip.summary!.descentFuelM3s).toBeCloseTo(s.descentFuelM3s, 10);
  },
);
