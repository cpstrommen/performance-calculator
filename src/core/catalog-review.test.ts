import { describe, it, expect } from "vitest";
import required from "../../data/catalog-requirements.json";
import {
  aircraft,
  engines,
  defaultScenario,
  decodeScenario,
  saveEnvelope,
} from "../data";
import { atmosphereAt } from "./atmosphere";
import { analyze, availablePower, fuelFlow, climbPower } from "./performance";
import { engineScenario } from "./selection";
import { U } from "./units";

it("includes each named requested aircraft and engine in the selectable catalog", () => {
  const a = new Set(aircraft.map((x) => x.id)),
    e = new Set(engines.map((x) => x.id));
  for (const id of Object.values(required.aircraft).flat())
    expect(a.has(id), id).toBe(true);
  for (const id of required.engines) expect(e.has(id), id).toBe(true);
});

describe("RAJAY IO-360-A1A continuous reference", () => {
  const a = aircraft.find((x) => x.id === "m20e")!;
  const stock = engines.find((x) => x.id === a.engineId)!;
  const e = engines.find((x) => x.id === "io360-a1a-rajay")!;
  const s = engineScenario(a, stock, e, defaultScenario(a));
  it("uses unboosted power below engagement and the AFMS MAP/RPM bands above", () => {
    const at = (h: number) => atmosphereAt(s.atmosphere, h * U.ft);
    expect(availablePower(e, at(3000), s)).toBeCloseTo(
      availablePower(stock, at(3000), s)!,
      6,
    );
    const continuous = (((e.ratedPowerW * 27) / 29.92) * 2500) / 2700;
    for (const h of [4000, 12000, 19500])
      expect(availablePower(e, at(h), s)).toBeCloseTo(continuous, 6);
    const upper = (((e.ratedPowerW * 25) / 29.92) * 2500) / 2700;
    for (const h of [20500, 24500])
      expect(availablePower(e, at(h), s)).toBeCloseTo(upper, 6);
    expect(availablePower(e, at(26000), s)).toBeLessThan(upper);
  });
  it("loads 2500-RPM controls and enforces the continuous RPM ceiling when requested power rises", () => {
    expect(s.propRPM).toBe(2500);
    expect(s.propellerId).toBe("hartzell-f7497");
    const p = analyze(a, stock, e, {
      ...s,
      mixture: "rich",
      objective: "selected",
      powerFraction: 1,
      propRPM: 2700,
    }).result!.point!;
    expect(p.propeller.rpm).toBeLessThanOrEqual(2500);
    expect(p.powerW).toBeLessThanOrEqual(
      (((e.ratedPowerW * 27) / 29.92) * 2500) / 2700 + 1e-6,
    );
    expect(p.requestedFraction).toBe(1);
  });
});

describe("symmetric twin accounting", () => {
  for (const id of ["p2006t", "p2006t-ng", "p2012", "p2012-continental"]) {
    it(`sums ${id} shaft power, fuel and thrust while keeping propeller controls per engine`, () => {
      const a = aircraft.find((x) => x.id === id)!,
        e = engines.find((x) => x.id === a.engineId)!,
        s = defaultScenario(a);
      const r = analyze(a, e, e, s).result!,
        p = r.point!;
      expect(a.engineCount).toBe(2);
      expect(p.powerW).toBeCloseTo(2 * p.propeller.powerW, 7);
      expect(p.fuelM3s).toBeCloseTo(2 * fuelFlow(p.propeller.powerW, e, s), 12);
      expect(p.fraction).toBeCloseTo(p.powerW / (2 * e.ratedPowerW), 10);
      expect(Math.abs(p.climbMs)).toBeLessThan(1e-7); // Total thrust balances whole-aircraft drag.
      const single = analyze({ ...a, engineCount: 1 }, e, e, s).result!.point;
      if (single) expect(p.speedMs).toBeGreaterThan(single.speedMs);
      const c = climbPower(a, e, r.at, s, p.speedMs, e)!;
      expect(c.usefulW).toBeLessThanOrEqual(0.94 * c.powerW + 1e-7);
    });
  }
});

it("keeps .5 scenario inputs when moving to the expanded catalog", () => {
  const s = defaultScenario(aircraft[0]);
  const saved = { ...saveEnvelope(s), modelVersion: "2026.12.12.5" };
  expect(decodeScenario(saved).scenario).toEqual(s);
});
