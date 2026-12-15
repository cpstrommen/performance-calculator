import { describe, expect, it } from "vitest";
import {
  airDataAt,
  altitudeForDensity,
  altitudeForPressure,
  casFromMach,
  impactRatio,
  machFromCas,
  solveAirData,
  standardAtmosphere,
  fluxUnit,
} from "./airdata";
import type { AirDataKey } from "./airdata";
import { U } from "../core/units";

describe("extended atmosphere and compressible air data", () => {
  it("matches standard atmosphere layer reference values and inverts both altitude definitions", () => {
    for (const [h, t, p] of [
      [0, 288.15, 101325],
      [11000, 216.65, 22632.04],
      [20000, 216.65, 5474.877],
      [32000, 228.65, 868.015],
    ]) {
      const at = standardAtmosphere(h);
      expect(at.temperatureK).toBeCloseTo(t, 6);
      expect(at.pressurePa).toBeCloseTo(p, 1);
      expect(altitudeForPressure(at.pressurePa)).toBeCloseTo(h, 4);
      expect(altitudeForDensity(at.density)).toBeCloseTo(h, 4);
    }
    expect(standardAtmosphere(50000 * U.ft).temperatureK).toBeCloseTo(
      216.65,
      6,
    );
  });
  it("matches the sea-level CAS/TAS identity, reverses compressible conversions, and uses mass per area per second", () => {
    const point = airDataAt(0.5, 0);
    expect(point.kcas).toBeCloseTo(point.ktas, 8);
    for (const h of [0, 15000, 35000, 51000, 60000])
      for (const m of [0.05, 0.5, 0.8, 0.935, 0.99, 1, 1.01, 2, 2.04]) {
        const p = standardAtmosphere(h * U.ft).pressurePa;
        expect(machFromCas(casFromMach(m, p), p)).toBeCloseTo(m, 10);
      }
    expect(fluxUnit).toBeCloseTo(703.06958, 4);
    expect(point.massFlux).toBeCloseTo(
      (point.density * point.ktas * U.knot * U.inch ** 2) / U.lb,
      10,
    );
  });
  it("uses normal-shock pitot pressure above Mach 1", () => {
    expect(impactRatio(2)).toBeCloseTo(4.640440813, 8);
    const point = airDataAt(2, 60000);
    expect(point.ktas).toBeCloseTo(1147.14, 2);
    expect(point.kcas).toBeCloseTo(430.03, 2);
    expect(point.tat).toBeCloseTo(116.82, 2);
    const result = solveAirData(
      { kcas: point.kcas, pressureAltitude: 60000 },
      true,
    );
    expect(result.point?.mach).toBeCloseTo(2, 6);
  });
  it("recognizes separate subsonic and supersonic ISA solutions for CAS and TAT", () => {
    const low = airDataAt(0.64, 20000);
    const high = airDataAt(1.097962466, 47461.039);
    expect(high.tat).toBeCloseTo(low.tat, 5);
    expect(high.kcas).toBeCloseTo(low.kcas, 5);
    for (const point of [low, high]) {
      const result = solveAirData(
        {
          kcas: low.kcas,
          tat: low.tat,
          pressureAltitude: point.pressureAltitude,
        },
        true,
      );
      expect(result.point?.mach).toBeCloseTo(point.mach, 6);
    }
  });
  it("uses kelvin in total temperature and honors the recovery factor", () => {
    const ideal = airDataAt(0.8, 35000, -40, 1),
      recovered = airDataAt(0.8, 35000, -40, 0.98);
    expect(ideal.tat).toBeCloseTo(233.15 * 1.128 - 273.15, 8);
    expect(recovered.tat).toBeLessThan(ideal.tat);
    expect(recovered.ktas).toBeCloseTo(ideal.ktas, 10);
  });
  it("solves diverse independent non-ISA input combinations", () => {
    const original = airDataAt(0.73, 28000, -30, 0.98);
    const combinations: AirDataKey[][] = [
      ["kcas", "sat", "pressureAltitude"],
      ["kcas", "ktas", "mach"],
      ["mach", "tat", "pressureAltitude"],
      ["mach", "ktas", "densityAltitude"],
      ["mach", "densityAltitude", "massFlux"],
      ["kcas", "pressureAltitude", "massFlux"],
      ["pressureAltitude", "densityAltitude", "massFlux"],
      ["kcas", "tat", "massFlux"],
      ["ktas", "tat", "pressureAltitude"],
      ["sat", "tat", "pressureAltitude"],
      ["sat", "densityAltitude", "massFlux"],
    ];
    for (const keys of combinations) {
      const inputs = Object.fromEntries(keys.map((k) => [k, original[k]]));
      const result = solveAirData(inputs, false, 0.98);
      expect(result.status, keys.join(",")).toBe("solved");
      expect(result.point!.mach).toBeCloseTo(original.mach, 6);
      expect(result.point!.pressureAltitude).toBeCloseTo(
        original.pressureAltitude,
        2,
      );
      expect(result.point!.sat).toBeCloseTo(original.sat, 5);
    }
  });
  it("uses ISA as a constraint rather than silently replacing an input", () => {
    const original = airDataAt(0.78, 35000);
    for (const inputs of [
      { mach: 0.78, pressureAltitude: 35000 },
      { kcas: original.kcas, ktas: original.ktas },
      { densityAltitude: 35000, massFlux: original.massFlux },
    ]) {
      const result = solveAirData(inputs, true);
      expect(result.status).toBe("solved");
      expect(result.point!.pressureAltitude).toBeCloseTo(35000, 2);
    }
    expect(
      solveAirData({ mach: 0.78, pressureAltitude: 35000, sat: 0 }, true)
        .status,
    ).toBe("conflict");
  });
  it("solves every independent three-field combination without ISA", () => {
    const point = airDataAt(0.73, 28000, -30, 0.98);
    const keys: AirDataKey[] = [
      "kcas",
      "ktas",
      "mach",
      "sat",
      "tat",
      "pressureAltitude",
      "densityAltitude",
      "massFlux",
    ];
    const dependent = new Set(
      [
        ["mach", "sat", "tat"],
        ["mach", "sat", "ktas"],
        ["mach", "ktas", "tat"],
        ["sat", "ktas", "tat"],
        ["pressureAltitude", "mach", "kcas"],
        ["densityAltitude", "ktas", "massFlux"],
        ["sat", "pressureAltitude", "densityAltitude"],
      ].map((set) => set.sort().join(",")),
    );
    for (let i = 0; i < keys.length; i++)
      for (let j = i + 1; j < keys.length; j++)
        for (let k = j + 1; k < keys.length; k++) {
          const selected = [keys[i], keys[j], keys[k]],
            name = [...selected].sort().join(",");
          const result = solveAirData(
            Object.fromEntries(selected.map((key) => [key, point[key]])),
            false,
            0.98,
          );
          expect(result.status, name).toBe(
            dependent.has(name) ? "incomplete" : "solved",
          );
          if (result.point)
            expect(result.point.pressureAltitude, name).toBeCloseTo(
              point.pressureAltitude,
              1,
            );
        }
  });
  it("solves ISA two-field combinations and identifies their ambiguities", () => {
    const point = airDataAt(0.64, 20000);
    const keys: AirDataKey[] = [
      "kcas",
      "ktas",
      "mach",
      "sat",
      "tat",
      "pressureAltitude",
      "densityAltitude",
      "massFlux",
    ];
    const dependent = new Set(
      [
        ["sat", "pressureAltitude"],
        ["sat", "densityAltitude"],
        ["pressureAltitude", "densityAltitude"],
      ].map((set) => set.sort().join(",")),
    );
    for (let i = 0; i < keys.length; i++)
      for (let j = i + 1; j < keys.length; j++) {
        const selected = [keys[i], keys[j]],
          name = [...selected].sort().join(",");
        const result = solveAirData(
          Object.fromEntries(selected.map((key) => [key, point[key]])),
          true,
        );
        expect(result.status, name).toBe(
          dependent.has(name)
            ? "incomplete"
            : name === "massFlux,tat" || name === "kcas,tat"
              ? "ambiguous"
              : "solved",
        );
        if (result.point)
          expect(result.point.pressureAltitude, name).toBeCloseTo(20000, 1);
      }
  });
  it("does not invent missing pressure or a stratospheric altitude", () => {
    const original = airDataAt(0.78, 35000, -30);
    expect(solveAirData({ mach: 0.78 }, false).status).toBe("incomplete");
    expect(
      solveAirData({ mach: 0.78, ktas: original.ktas, sat: -30 }, false).status,
    ).toBe("incomplete");
    expect(solveAirData({ mach: 0.78, sat: -56.5 }, true).status).toBe(
      "incomplete",
    );
  });
  it("rejects nonphysical and conflicting values without returning a point", () => {
    expect(
      solveAirData({ mach: 3.1, pressureAltitude: 20000 }, true).status,
    ).toBe("invalid");
    expect(
      solveAirData({ mach: -0.1, pressureAltitude: 20000 }, true).status,
    ).toBe("invalid");
    expect(
      solveAirData({ mach: NaN, pressureAltitude: 20000 }, true).status,
    ).toBe("invalid");
    expect(
      solveAirData({ mach: 0.5, sat: -300, pressureAltitude: 20000 }, false)
        .status,
    ).toBe("invalid");
    expect(
      solveAirData({ mach: 0.5, pressureAltitude: 20000 }, true, 0).status,
    ).toBe("invalid");
    const result = solveAirData(
      { mach: 0.8, kcas: 120, pressureAltitude: 35000, sat: -40 },
      false,
    );
    expect(result.status).toBe("conflict");
    expect(result.point).toBeNull();
  });
});
