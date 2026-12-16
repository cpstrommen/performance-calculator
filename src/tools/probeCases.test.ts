import { describe, expect, it } from "vitest";
import { U } from "../core/units";
import { probeAltitudeClass } from "./icing";
import { probeRun, readProbeLibrary, referenceCondition } from "./probeCases";
import type { ProbeCase } from "./probeCases";

// Deliberately synthetic inputs. No licensed reference data is needed in CI.
const c = {
  name: "Synthetic",
  kind: "mixed",
  group: "3",
  pitot: [0, 9, -9],
  combined: [0, 8, -8],
  altitudeFt: 19000,
  ktas: 230,
  sat: -15,
  mach: 0.37,
  mmd: [120, 180],
  mvd: [25, 25],
  stages: [{ lwc: 0.7, iwc: 2.2, seconds: 90 }],
} satisfies ProbeCase;
const review = { mach: 0.5, speedRatio: 0.8, machDrop: 0.15 };

describe("local probe cases", () => {
  it("uses inclusive public cruise bands and leaves the second band unresolved", () => {
    expect(
      [NaN, -1, 23000, 23001, 31000, 31001, 42000, 42001].map(
        probeAltitudeClass,
      ),
    ).toEqual([null, null, "1", "2", "2", "3", "3", "4"]);
  });
  it("validates the imported library before use", () => {
    const read = (...cases: unknown[]) =>
      readProbeLibrary(
        JSON.stringify({ format: "aerfec-probe-v1", review, cases }),
      );
    expect(read(c).cases).toEqual([c]);
    expect(() => read(c, c)).toThrow();
    for (const patch of [
      { mvd: [30, 10] },
      { stages: [] },
      { group: "2" },
      { ktas: 0 },
      { pitot: [] },
      { stages: [{ lwc: -1, iwc: 3, seconds: 60 }] },
    ])
      expect(() => read({ ...c, ...patch })).toThrow();
  });
  it("conserves ideal total temperature and each phase's mass flux in either direction", () => {
    const { ref, test, stages } = probeRun(
      c,
      review,
      1.3,
      0,
      0,
      { ktas: 150 },
      6000,
    );
    expect(ref.ktas).toBeCloseTo(c.ktas, 9);
    expect(ref.mach).not.toBe(c.mach);
    expect(test.pressureAltitude).toBe(6000);
    expect(test.tat).toBeCloseTo(ref.tat, 9);
    expect(test.sat).toBeGreaterThan(ref.sat);
    const x = stages[0];
    expect(x.scaledLwc * test.ktas).toBeCloseTo(x.lwc * ref.ktas, 9);
    expect(x.scaledIwc * test.ktas).toBeCloseTo(x.iwc * ref.ktas, 9);
    expect(x.flux).toBeCloseTo(
      (1.3 * (x.lwc + x.iwc) * ref.ktas * U.knot) / 1000,
      9,
    );
    const reverse = probeRun(c, review, 1.3, 0, 0, { sat: test.sat });
    expect(reverse.test.ktas).toBeCloseTo(test.ktas, 9);
    expect(reverse.stages[0].localIwc).toBeCloseTo(x.localIwc, 9);
    expect(() => probeRun(c, review, 1, 0, 0, { sat: ref.tat + 1 })).toThrow();
    expect(() => probeRun(c, review, 0, 0, 0)).toThrow();
  });
  it("uses speed ratio or Mach reduction according to the reference case", () => {
    expect(probeRun(c, review, 1, 0, 0, { ktas: 184 }).review).toBe(true);
    expect(probeRun(c, review, 1, 0, 0, { ktas: 185 }).review).toBe(false);
    const fast = { ...c, ktas: 390, mach: 0.61 };
    expect(probeRun(fast, review, 1, 0, 0, { ktas: 308 }).review).toBe(false);
    expect(probeRun(fast, review, 1, 0, 0, { ktas: 250 }).review).toBe(true);
  });
  it("applies altitude restrictions only to the affected crystal cases", () => {
    const crystal = {
      ...c,
      kind: "crystal",
      stages: [{ lwc: 0, iwc: 2, seconds: 50 }],
    } as const;
    for (const group of ["2a", "2b", "3", "4"] as const) {
      const run = () =>
        probeRun(
          { ...crystal, stages: [...crystal.stages], group },
          review,
          1,
          0,
          0,
          undefined,
          0,
        );
      if (group === "2a") expect(run().test.pressureAltitude).toBe(0);
      else expect(run).toThrow(/altitude/);
    }
  });
  it("uses CAS for rain with exclusive bounds", () => {
    const rain: ProbeCase = {
      ...c,
      kind: "rain",
      kcas: 147,
      altitudeBelow: 9000,
      satBelow: 13,
    };
    const point = referenceCondition(rain, 4700, 7);
    expect(point.kcas).toBeCloseTo(147, 8);
    expect(point.ktas).toBeGreaterThan(point.kcas);
    expect(() => referenceCondition(rain, 9000, 7)).toThrow();
    expect(() => referenceCondition(rain, 0, 13)).toThrow();
    expect(() => probeRun(rain, review, 1, 0, 0, { ktas: 120 })).toThrow();
  });
  it("preserves stage order, timing and event-based deicing", () => {
    const stages = [
      { lwc: 0.4, iwc: 0, seconds: 80 },
      { lwc: 0.9, iwc: 0, seconds: 45 },
    ];
    const cycle = probeRun({ ...c, kind: "cycle", stages }, review, 1, 0, 0, {
      ktas: 150,
    });
    expect(cycle.stages).toMatchObject(stages);
    const deice = probeRun(
      { ...c, kind: "deice", stages: [{ ...stages[0], seconds: null }] },
      review,
      1,
      0,
      0,
    );
    expect(deice.stages[0].seconds).toBeNull();
  });
});
