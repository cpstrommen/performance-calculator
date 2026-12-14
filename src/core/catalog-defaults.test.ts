import { describe, it, expect } from "vitest";
import { aircraft, engines, defaultScenario } from "../data";
import { analyze } from "./performance";
import { engineScenario, solvablePropellers } from "./selection";
describe("catalog defaults", () => {
  for (const a of aircraft)
    it(`opens ${a.id} with a level-flight result`, () => {
      const e = engines.find((e) => e.id === a.engineId)!,
        s = defaultScenario(a),
        r = analyze(a, e, e, s);
      expect(r.errors).toEqual([]);
      expect(r.result?.load.inCG).toBe(true);
      expect(r.result?.load.withinWeight).toBe(true);
      if (e.kind === "jet") {
        expect(r.result?.power).toBeNull();
        expect(r.result?.point).toBeNull();
      } else expect(r.result?.point).not.toBeNull();
    });
  for (const e of engines.filter((e) => e.kind !== "jet"))
    it(`supplies ${e.id} power, fuel and a solvable propeller`, () => {
      const a = aircraft[0],
        stock = engines.find((e) => e.id === a.engineId)!,
        s = engineScenario(a, stock, e, defaultScenario(a)),
        r = analyze(a, stock, e, s);
      expect(r.errors).toEqual([]);
      expect(r.result?.point).toBeTruthy();
      expect(r.result?.point!.fuelM3s).toBeGreaterThan(0);
      expect(s.manualPowerW).toBeNull();
      expect(s.manualFuelM3s).toBeNull();
      for (const p of solvablePropellers(a, stock, e, s))
        expect(p.id).toBeTruthy();
    });
});
