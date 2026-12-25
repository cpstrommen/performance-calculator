import { it, expect, describe } from "vitest";
import { aircraft, engines, defaultScenario } from "../data";
import { analyze, availablePower } from "./performance";
import { atmosphereAt } from "./atmosphere";
import { engineScenario, propellerSolutions } from "./selection";
import { replacementCG, enginePosition } from "./loading";
import {
  altitudeSweep,
  propulsionAt,
  speedSweep,
  sweepControls,
} from "./propulsion";
import { U } from "./units";

const a = aircraft[0],
  stock = engines.find((e) => e.id === a.engineId)!,
  base = defaultScenario(a);
describe("propulsion and cruise consistency", () => {
  for (const objective of [
    "selected",
    "fast",
    "range",
    "endurance",
    "optimized",
    "controls",
  ] as const) {
    it("matches cruise power, flow and thrust for " + objective, () => {
      const s = { ...base, objective };
      const { at, point } = analyze(a, stock, stock, s).result!;
      expect(point).toBeTruthy();
      const sweep = sweepControls(s, point);
      const p = propulsionAt(stock, sweep, at, point!.speedMs)!;
      expect(p.powerW).toBeCloseTo(point!.powerW, 4);
      expect(p.flow).toBeCloseTo(point!.fuelM3s, 10);
      expect(p.thrustN).toBeCloseTo(point!.propeller.thrustN, 5);
      expect((p.ct * p.advanceRatio) / p.cp).toBeCloseTo(p.efficiency, 7);
      expect(p.usefulW).toBeCloseTo(p.powerW * p.efficiency, 4);
      expect((p.shaftTorqueNm * p.shaftRPM * Math.PI) / 30).toBeCloseTo(
        p.powerW,
        5,
      );
    });
  }
  for (const id of ["pt6a27", "rotax915", "io360-a1a-rajay", "tsio550-c"]) {
    it("uses the installed rating and drive for " + id, () => {
      const e = engines.find((x) => x.id === id)!;
      const s = engineScenario(a, stock, e, base);
      const r = analyze(a, stock, e, s).result!;
      const h = altitudeSweep(e, s, 25000 * U.ft);
      expect(h.find((row) => row.altitudeM === s.altitudeM)!.maximum).toBe(
        r.power,
      );
      for (const row of h) {
        expect(row.maximum).toBe(
          availablePower(e, atmosphereAt(s.atmosphere, row.altitudeM), s),
        );
        expect(row.target).toBeLessThanOrEqual(row.maximum);
        expect(row.targetFlow).toBeLessThanOrEqual(row.fullFlow);
      }
      const points = speedSweep(e, s, r.at, 240 * U.knot, r.point!.speedMs);
      expect(points[0].speedMs).toBe(0);
      expect(points[0].efficiency).toBe(0);
      expect(points[0].thrustN).toBeGreaterThan(0);
      for (const p of points) {
        expect(p.propTorqueNm).toBeCloseTo(
          p.shaftTorqueNm * s.reductionRatio,
          6,
        );
        expect(p.powerW).toBeLessThanOrEqual(p.target + 1e-4);
        expect(p.tipMach).toBeCloseTo(
          Math.hypot(p.speedMs, (Math.PI * s.propDiameterM * p.rpm) / 60) /
            r.at.soundSpeed,
          8,
        );
        expect(p.mapLimitPa === null).toBe(e.kind === "turboprop");
      }
    });
  }
  it("reports one propeller for a twin even though cruise totals include both", () => {
    const twin = aircraft.find((ac) => ac.id === "p2006t-ng")!,
      e = engines.find((x) => x.id === twin.engineId)!;
    const s = defaultScenario(twin),
      r = analyze(twin, e, e, s).result!;
    const p = propulsionAt(e, s, r.at, r.point!.speedMs)!;
    expect(p.powerW * 2).toBeCloseTo(r.point!.powerW, 5);
    expect(p.flow * 2).toBeCloseTo(r.point!.fuelM3s, 10);
  });
  it("keeps single-point overrides out of both sweeps and rejects jets", () => {
    const at = atmosphereAt(base.atmosphere, base.altitudeM);
    for (const s of [
      { ...base, manualPowerW: 80 * U.hp },
      { ...base, manualFuelM3s: 0.00001 },
    ]) {
      expect(altitudeSweep(stock, s, 7000)).toEqual([]);
      expect(speedSweep(stock, s, at, 100)).toEqual([]);
    }
    expect(
      propulsionAt(
        engines.find((e) => e.kind === "jet")!,
        base,
        at,
        60,
      ),
    ).toBeNull();
  });
  it("reproduces every comparison row when the propeller is applied", () => {
    const rows = propellerSolutions(a, stock, stock, base);
    expect(rows.length).toBeGreaterThan(1);
    for (const { settings, point } of rows) {
      const active = analyze(a, stock, stock, { ...base, ...settings }).result!
        .point!;
      expect(active.speedMs).toBe(point.speedMs);
      expect(active.fuelM3s).toBe(point.fuelM3s);
    }
  });
  it("inverts the installation moment calculation", () => {
    const input = {
      emptyMassKg: 700,
      emptyCGM: 1,
      removedMassKg: 110,
      removedArmM: -0.4,
      newMassKg: 150,
    };
    const targetCGM = replacementCG(input, -0.5);
    expect(targetCGM).toBeCloseTo(669 / 740, 8);
    const solution = enginePosition({
      ...input,
      targetCGM,
      newCGFromMountM: null,
    });
    expect(solution.requiredArmM).toBeCloseTo(-0.5, 8);
    expect(solution.newEmptyMassKg).toBe(740);
  });
});
