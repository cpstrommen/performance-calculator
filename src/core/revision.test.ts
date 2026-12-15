import { describe, it, expect } from "vitest";
import {
  aircraft,
  engines,
  defaultScenario,
  decodeScenario,
  saveEnvelope,
} from "../data";
import { atmosphereAt } from "./atmosphere";
import { availablePower, analyze, fuelFlow } from "./performance";
import { propDefaults, propellers } from "./propeller";
import { displayUnits } from "./displayUnits";
import { U } from "./units";
const a = aircraft[0],
  stock = engines.find((e) => e.id === a.engineId)!,
  s = defaultScenario(a);
describe("power and altitude regressions", () => {
  it("retains the mathematical cruise solution above VNE and flags its envelope status", () => {
    const e = engines.find((e) => e.id === "tsio550-g")!,
      c = {
        ...s,
        engineId: e.id,
        ...propDefaults(
          propellers.find((p) => p.id === "hartzell-blended")!,
          e,
        ),
        altitudeM: 15000 * U.ft,
      };
    const p = analyze(a, stock, e, c).result?.point;
    expect(p).toBeTruthy();
    expect(p!.aboveVne).toBe(true);
    expect(p!.speedMs).toBeGreaterThan(a.vne!.speedMs);
  });
  it("distinguishes requested percent from delivered percent on an RPM-limited propeller", () => {
    const e = engines.find((e) => e.id === "io390-exp119")!,
      c = {
        ...s,
        engineId: e.id,
        objective: "selected" as const,
        powerFraction: 0.65,
        ...propDefaults(
          propellers.find((p) => p.id === "sensenich-72-52")!,
          e,
        ),
      };
    const p = analyze(a, stock, e, c).result!.point!;
    expect(p.requestedFraction).toBe(0.65);
    expect(p.fraction).toBeLessThan(0.3);
    expect(p.propeller.state).toBe("RPM limit");
  });
  for (const id of [
    "tsio360-mb",
    "rotax914",
    "rotax915",
    "rotax916",
    "tsio520-d",
    "tsio550-c",
    "tsio550-g",
  ])
    it(`holds ${id} rated power through its source critical altitude`, () => {
      const e = engines.find((e) => e.id === id)!,
        critical = e.criticalAltitudeM!;
      for (const altitude of [0, critical / 2, critical])
        expect(
          availablePower(e, atmosphereAt(s.atmosphere, altitude), s),
        ).toBeCloseTo(e.ratedPowerW, 5);
      expect(
        availablePower(e, atmosphereAt(s.atmosphere, critical + 500 * U.ft), s),
      ).toBeLessThan(e.ratedPowerW);
    });
  it("increases turbo TAS below critical altitude at fixed delivered power with a governing propeller", () => {
    const e = engines.find((e) => e.id === "tsio550-g")!,
      c = {
        ...s,
        engineId: e.id,
        ...propDefaults(
          propellers.find((p) => p.id === "hartzell-blended")!,
          e,
        ),
      };
    const ps = [0, 5000, 10000, 15000].map(
      (h) => analyze(a, stock, e, { ...c, altitudeM: h * U.ft }).result!.point!,
    );
    for (let i = 1; i < ps.length; i++) {
      expect(ps[i].speedMs).toBeGreaterThan(ps[i - 1].speedMs);
      expect(ps[i].powerW).toBeCloseTo(ps[0].powerW, 4);
      expect(ps[i].propeller.state).toBe("Governing");
    }
  });
  it("allows fixed-pitch TAS to fall when RPM-limited absorption loses power at altitude", () => {
    const e = engines.find((e) => e.id === "tsio550-g")!,
      c = {
        ...s,
        engineId: e.id,
        ...propDefaults(
          propellers.find((p) => p.id === "sensenich-70-78")!,
          e,
        ),
      };
    const low = analyze(a, stock, e, { ...c, altitudeM: 0 }).result!.point!,
      high = analyze(a, stock, e, { ...c, altitudeM: 15000 * U.ft }).result!
        .point!;
    expect(low.propeller.state).toBe("RPM limit");
    expect(high.powerW).toBeLessThan(low.powerW);
    expect(high.speedMs).toBeLessThan(low.speedMs);
  });
  it("anchors TP-R150 fuel at its published eco point and uses positive defaults at other settings", () => {
    const e = engines.find((e) => e.id === "tpr150")!,
      c = {
        ...s,
        bsfcLbHpHr: e.defaultBSFC,
        fuelDensityKgM3: e.fuelDensityKgM3,
      };
    expect(
      (fuelFlow(e.fuelReference!.powerW, e, c) * 3600) / 0.001,
    ).toBeCloseTo(19, 6);
    expect(fuelFlow(e.ratedPowerW, e, c)).toBeGreaterThan(
      fuelFlow(e.ratedPowerW * 0.5, e, c),
    );
  });
  it("migrates existing schema-2 scenarios instead of resetting their inputs", () => {
    const value = saveEnvelope({ ...s, altitudeM: 7000 * U.ft });
    expect(
      decodeScenario({ ...value, modelVersion: "2026.12.12.3" }).scenario
        .altitudeM,
    ).toBe(7000 * U.ft);
  });
});
describe("added airframe configuration", () => {
  it("exposes retractable gear separately from whether a gear CG moment has been digitized", () => {
    const ac = aircraft.find((a) => a.id === "legacy")!,
      engine = engines.find((e) => e.id === ac.engineId)!,
      scenario = defaultScenario(ac);
    expect(ac.retractableGear).toBe(true);
    const up = analyze(ac, engine, engine, scenario).result!.point!,
      down = analyze(ac, engine, engine, { ...scenario, gearDown: true })
        .result!.point!;
    expect(down.speedMs).toBeLessThan(up.speedMs);
    expect(ac.gearMomentKgM).toBe(0);
  });
});
describe("display systems", () => {
  it("uses US gallons for Imperial and keeps independent mph/miles and Celsius/Fahrenheit conversions", () => {
    const imperial = displayUnits("imperial"),
      aviation = displayUnits("aviation"),
      metric = displayUnits("metric");
    expect(imperial.volume).toBe(U.gal);
    expect(imperial.volumeName).toBe("US gal");
    expect(imperial.distance).toBe(U.mile);
    expect(imperial.speed).toBe(U.mph);
    expect(15 * imperial.temperatureScale + imperial.temperatureOffset).toBe(
      59,
    );
    expect(aviation.speed).toBe(U.knot);
    expect(1000 * metric.volume).toBe(1);
    expect(imperial.moment).toBe(U.lb * U.inch);
  });
});
