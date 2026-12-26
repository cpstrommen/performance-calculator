import { describe, expect, it } from "vitest";
import {
  aircraft,
  engines,
  defaultScenario,
  decodeScenario,
  saveEnvelope,
} from "../data";
import { assemblyDefaults } from "./installation";
import { enginePosition } from "./loading";
import { engineScenario } from "./selection";
import { propDefaults, propellers } from "./propeller";
import { U } from "./units";

const engine = (id: string) => engines.find((e) => e.id === id)!;
const a = aircraft[0],
  stock = engine(a.engineId);
const s = defaultScenario(a);

describe("installation defaults", () => {
  it(
    "balances every unchanged assembly at its original arm",
    { timeout: 30000 },
    () => {
      for (const a of aircraft) {
        const stock = engine(a.engineId);
        const s = defaultScenario(a);
        const defaults = assemblyDefaults(a, stock, stock, s);
        expect(defaults.removedMassKg, a.id).toBeGreaterThan(0);
        expect(defaults.removedMassKg, a.id).toBeLessThan(s.emptyMassKg);
        expect(defaults.newMassKg, a.id).toEqual(defaults.removedMassKg);
        const result = enginePosition({
          ...s,
          ...defaults,
          targetCGM: s.emptyCGM,
          newCGFromMountM: null,
        });
        expect(result.newEmptyMassKg, a.id).toBeCloseTo(s.emptyMassKg, 9);
        expect(result.movementM, a.id).toBeCloseTo(0, 9);
      }
    },
  );
  it("keeps the stock baseline and scales a propeller change across both nacelles", () => {
    const other = propellers.find((p) => p.id === "whirlwind300-72")!;
    const next = { ...s, ...propDefaults(other, stock) };
    const b = assemblyDefaults(a, stock, stock, next);
    expect((b.newMassKg - b.removedMassKg) / U.lb).toBeCloseTo(36 - 58.5, 6);
    const twin = assemblyDefaults({ ...a, engineCount: 2 }, stock, stock, next);
    expect(twin.newMassKg).toBe(2 * b.newMassKg);
    expect(twin.removedMassKg).toBe(2 * b.removedMassKg);
    const changed = assemblyDefaults(a, stock, engine("pt6a27"), {
      ...next,
      emptyCGM: 5,
    });
    expect(changed.removedArmM).toBe(b.removedArmM);
    expect(changed.removedMassKg).toBe(b.removedMassKg);
    expect(changed.newMassKg).not.toBe(b.newMassKg);
  });
  it("selects a documented pairing on a swap and restores the original airframe propeller", () => {
    const next = engineScenario(a, stock, engine("io360-l2a"), s);
    expect(next.propellerId).toBe("mccauley-76-60");
    expect(engineScenario(a, stock, stock, next).propellerId).toBe(
      a.defaultPropellerId,
    );
  });
  it("loads older exports with no applied swap and rejects incomplete saved assemblies", () => {
    const saved = saveEnvelope(s);
    const { appliedSwap, ...before } = saved.scenario;
    expect(
      decodeScenario({ ...saved, scenario: before }).scenario.appliedSwap,
    ).toBeNull();
    expect(() =>
      decodeScenario({
        ...saved,
        scenario: { ...before, appliedSwap: { originalMassKg: -1 } },
      }),
    ).toThrow("Invalid assembly");
  });
});
