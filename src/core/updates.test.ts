import { describe, it, expect } from "vitest";
import { aircraft, engines, defaultScenario } from "../data";
import { atmosphereAt } from "./atmosphere";
import { analyze, climbPower } from "./performance";
import { propDefaults, propellerPoint, propellers } from "./propeller";
import { engineScenario } from "./selection";
import { cgBoundsAtMass, loading } from "./loading";
import { mission } from "./mission";
import { U } from "./units";

const a = aircraft.find((a) => a.id === "rv-7")!;
const stock = engines.find((e) => e.id === a.engineId)!;

describe("planning-fuel still-air range", () => {
  it("uses loaded fuel after the time reserve, independently of wind", () => {
    const s = defaultScenario(a);
    const p = analyze(a, stock, stock, s).result!.point!;
    const wind = analyze(a, stock, stock, { ...s, windMs: -25 * U.knot })
      .result!.point!;
    expect(p.stillAirRangeM).toBeCloseTo(
      p.speedMs * (s.fuelM3 / p.fuelM3s - s.reserveSeconds),
      6,
    );
    expect(p.reserveFuelM3 + p.cruiseFuelM3).toBeCloseTo(s.fuelM3, 10);
    expect(wind.stillAirRangeM).toBe(p.stillAirRangeM);
    expect(wind.rangeM).toBeLessThan(p.rangeM);
    const longerReserve = analyze(a, stock, stock, {
      ...s,
      reserveSeconds: s.reserveSeconds + 600,
    }).result!.point!;
    expect(p.stillAirRangeM - longerReserve.stillAirRangeM).toBeCloseTo(
      p.speedMs * 600,
      6,
    );
  });
  it("returns zero cruise range when the reserve consumes the planning fuel", () => {
    const s = { ...defaultScenario(a), fuelM3: U.gal, reserveSeconds: 7200 };
    const p = analyze(a, stock, stock, s).result!.point!;
    expect(p.stillAirRangeM).toBe(0);
    expect(p.cruiseFuelM3).toBe(0);
    expect(p.reserveFuelM3).toBeGreaterThan(s.fuelM3);
  });
});

describe("PT6 installation controls and energy", () => {
  for (const id of ["pt6a27", "pt6a34", "pt6a112"]) {
    it(`replaces stale piston controls with a governed ${id} reference`, () => {
      const e = engines.find((e) => e.id === id)!;
      const old = {
        ...defaultScenario(a),
        ...propDefaults(
          propellers.find((p) => p.id === "sensenich-72-52")!,
          stock,
        ),
        powerFraction: 1,
        objective: "fast" as const,
        manualPowerW: 10000,
        manualFuelM3s: 0.000001,
      };
      const s = engineScenario(a, stock, e, old);
      const p = analyze(a, stock, e, s).result!.point!;
      expect(s.propellerId).toBe("hartzell-pt6-96");
      expect(s.propControl).toBe("constant-speed");
      expect(s.objective).toBe("selected");
      expect(s.manualPowerW).toBeNull();
      expect(s.manualFuelM3s).toBeNull();
      expect(p.propeller.state).toBe("Governing");
      expect(p.propeller.rpm).toBe(id === "pt6a112" ? 1900 : 2000);
      expect(p.fraction).toBeCloseTo(0.65, 6);
      expect(p.propeller.pitchDeg).toBeGreaterThan(25);
      expect(p.propeller.pitchDeg).toBeLessThan(45);
      const at = atmosphereAt(s.atmosphere, 0);
      const slow = propellerPoint(
        e,
        at,
        { ...s, propRPM: 1200 },
        50,
        e.ratedPowerW,
        e.ratedPowerW,
      );
      const torque =
        slow.powerW / (((2 * Math.PI * slow.rpm) / 60) * s.reductionRatio);
      expect(torque).toBeLessThanOrEqual(e.maxShaftTorqueNm! * (1 + 1e-8));
      // An engine swap cannot create useful climb energy beyond absorbed shaft energy.
      for (const speed of [35, 50, 75, 100]) {
        const c = climbPower(a, e, at, s, speed, stock)!;
        expect(c.usefulW).toBeGreaterThanOrEqual(0);
        expect(c.usefulW).toBeLessThanOrEqual(0.94 * c.powerW + 1e-8);
      }
    });
  }
});

it("locates the maximum-weight CG join on the tapered source envelope", () => {
  const mooney = aircraft.find((a) => a.id === "m20c")!;
  const max = cgBoundsAtMass(mooney, mooney.maxMassKg);
  const light = cgBoundsAtMass(mooney, 2000 * U.lb);
  expect(max.forwardM / U.inch).toBeCloseTo(46.5, 8);
  expect(max.aftM / U.inch).toBeCloseTo(49, 8);
  expect(max.forwardM).toBeGreaterThan(light.forwardM);
});

describe("informational loading-envelope boundaries", () => {
  for (const offset of [-20, 20]) {
    it(`continues cruise and a full mission with CG ${offset < 0 ? "forward" : "aft"} of the envelope`, () => {
      const s = defaultScenario(a);
      const baseline = analyze(a, stock, stock, s).result!.point!;
      const outside = { ...s, emptyCGM: s.emptyCGM + offset * U.inch };
      const result = analyze(a, stock, stock, outside);
      expect(result.result!.load.inCG).toBe(false);
      expect(result.errors).toEqual([]);
      expect(result.warnings.join(" ")).not.toMatch(/CG|loading|weight/i);
      // CG position does not change mass or the current untrimmed drag model.
      expect(result.result!.point!.speedMs).toBe(baseline.speedMs);
      expect(mission(a, stock, stock, outside).error).toBeNull();
    });
  }
  for (const phase of ["climb", "cruise"]) {
    it(`finishes the trip when fuel burn crosses the CG boundary during ${phase}`, () => {
      const s = { ...defaultScenario(a), fuelM3: 40 * U.gal };
      const baseline = mission(a, stock, stock, s);
      expect(baseline.error).toBeNull();
      const lastClimb = baseline.points
        .filter((p) => p.phase === "Climb")
        .at(-1)!;
      const startCG = loading(a, s).cgM;
      const climbCG = loading(a, s, s.fuelM3 - lastClimb.fuelBurnM3).cgM;
      const endCG = baseline.summary!.landing.cgM;
      const aft =
        phase === "climb" ? (startCG + climbCG) / 2 : (climbCG + endCG) / 2;
      const narrow = {
        ...a,
        cgEnvelope: a.cgEnvelope.map((v) => ({ ...v, aftM: aft })),
      };
      expect(loading(narrow, s).inCG).toBe(true);
      const trip = mission(narrow, stock, stock, s);
      expect(trip.error).toBeNull();
      expect(trip.summary!.landing.inCG).toBe(false);
      expect(trip.summary!.fuelBurnM3).toBe(baseline.summary!.fuelBurnM3);
      expect(loading(narrow, s, s.fuelM3 - lastClimb.fuelBurnM3).inCG).toBe(
        phase === "cruise",
      );
    });
  }
  it("calculates above reference maximum weight while retaining the loading status", () => {
    const s = {
      ...defaultScenario(a),
      emptyMassKg: 1350 * U.lb,
      fuelM3: 40 * U.gal,
    };
    const result = analyze(a, stock, stock, s);
    expect(result.result!.load.withinWeight).toBe(false);
    expect(result.result!.point).toBeTruthy();
    expect(result.errors).toEqual([]);
    expect(mission(a, stock, stock, s).summary).toBeTruthy();
    const invalid = analyze(a, stock, stock, { ...s, emptyMassKg: -1 });
    expect(invalid.result).toBeNull();
    expect(invalid.errors.length).toBeGreaterThan(0);
  });
});
