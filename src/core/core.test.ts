import { describe, expect, it } from "vitest";
import {
  aircraft,
  benchmarks,
  climbBenchmarks,
  decodeScenario,
  defaultScenario,
  engines,
  MODEL_VERSION,
  saveEnvelope,
  validateModels,
} from "../data";
import { atmosphereAt, casToTas, tasToCas, isa } from "./atmosphere";
import { enginePosition, loading } from "./loading";
import {
  aeroModel,
  availablePower,
  bestClimb,
  speedLimit,
  fuelFlow,
  requiredPower,
  solveCruise,
  stallEAS,
  turn,
  validateScenario,
} from "./performance";
import { mission } from "./mission";
import { interpolate, U } from "./units";

describe("atmosphere and unit boundaries", () => {
  const weather = defaultScenario(aircraft[0]).atmosphere;
  it("reproduces ISA sea level and the troposphere at 8000 ft", () => {
    expect(isa(0).density).toBeCloseTo(1.225, 4);
    const at = atmosphereAt(weather, 8000 * U.ft);
    expect(at.temperatureK).toBeCloseTo(272.3004, 4);
    expect(at.pressurePa).toBeCloseTo(75262, 0);
    expect(at.pressureAltitudeM / U.ft).toBeCloseTo(8000, 5);
    expect(at.densityAltitudeM / U.ft).toBeCloseTo(8000, 1);
  });
  it("distinguishes altimeter setting from station pressure", () => {
    const at = atmosphereAt(
      { ...weather, fieldElevationM: 5000 * U.ft, surfaceTempC: 25 },
      5000 * U.ft,
    );
    expect(at.pressurePa).toBeLessThan(weather.qnhPa);
    expect(at.pressureAltitudeM / U.ft).toBeCloseTo(5000, 4);
    expect(at.densityAltitudeM / U.ft).toBeGreaterThan(6000);
  });
  it("supports the isothermal limit, humidity, and rejects invalid profiles", () => {
    const isothermal = atmosphereAt({ ...weather, lapseKPerM: 0 }, 1000);
    expect(isothermal.pressurePa).toBeCloseTo(
      101325 * Math.exp((-U.g * 1000) / (287.05287 * 288.15)),
      5,
    );
    expect(atmosphereAt({ ...weather, dewPointC: 10 }, 0).density).toBeLessThan(
      atmosphereAt(weather, 0).density,
    );
    expect(() => atmosphereAt({ ...weather, dewPointC: 20 }, 0)).toThrow(
      /dew point/i,
    );
    expect(() => atmosphereAt({ ...weather, qnhPa: 29.92 }, 0)).toThrow(
      /altimeter/i,
    );
    expect(() => atmosphereAt(weather, 12000)).toThrow();
  });
  it("uses US gallons and refuses map extrapolation", () => {
    expect(U.gal * 1000).toBeCloseTo(3.785411784, 9);
    expect(
      interpolate(
        [
          [0, 0],
          [10, 100],
        ],
        5,
      ),
    ).toBe(50);
    expect(() =>
      interpolate(
        [
          [0, 0],
          [10, 100],
        ],
        11,
      ),
    ).toThrow(/outside/i);
  });
});

describe("loading and replacement assembly moments", () => {
  it("preserves total aircraft CG for a heavier and lighter replacement", () => {
    for (const newMassKg of [250, 150]) {
      const result = enginePosition({
        emptyMassKg: 1000,
        emptyCGM: 1.5,
        removedMassKg: 200,
        removedArmM: 0.5,
        newMassKg,
        targetCGM: 1.5,
        newCGFromMountM: -0.2,
      });
      expect(
        (result.remainingMomentKgM + newMassKg * result.requiredArmM) /
          result.newEmptyMassKg,
      ).toBeCloseTo(1.5, 12);
      expect(result.mountArmM).toBeCloseTo(result.requiredArmM + 0.2, 12);
      expect(result.movementM > 0).toBe(newMassKg > 200);
    }
  });
  it("does not confuse preserving engine moment with preserving aircraft CG", () => {
    const cg = (1000 * 1.5 - 200 * 0.5 + 200 * 0.5) / (1000 - 200 + 250);
    expect(cg).not.toBeCloseTo(1.5, 5);
    expect(() =>
      enginePosition({
        emptyMassKg: 100,
        emptyCGM: 1,
        removedMassKg: 200,
        removedArmM: 0,
        newMassKg: 150,
        targetCGM: 1,
        newCGFromMountM: null,
      }),
    ).toThrow();
  });
  it("applies documented Mooney gear retraction moment with a common datum", () => {
    const a = aircraft.find((a) => a.id === "m20e")!,
      s = defaultScenario(a);
    const up = loading(a, s),
      down = loading(a, { ...s, gearDown: true });
    expect(up.massKg).toBe(down.massKg);
    expect((up.momentKgM - down.momentKgM) / (U.lb * U.inch)).toBeCloseTo(
      588,
      8,
    );
  });
  it("reconciles fuel mass, moment and an adjustable seat arm", () => {
    const a = aircraft.find((a) => a.id === "c172s")!,
      s = defaultScenario(a);
    const full = loading(a, s),
      empty = loading(a, s, 0);
    expect(full.massKg - empty.massKg).toBeCloseTo(
      s.fuelM3 * s.fuelDensityKgM3,
      10,
    );
    expect(full.momentKgM - empty.momentKgM).toBeCloseTo(
      s.fuelM3 * s.fuelDensityKgM3 * a.fuelArmM,
      10,
    );
    const moved = loading(a, {
      ...s,
      stationArms: { ...s.stationArms, pilot: 46 * U.inch },
    });
    expect(moved.momentKgM - full.momentKgM).toBeCloseTo(
      s.stationMasses.pilot * (46 * U.inch - s.stationArms.pilot),
      10,
    );
    expect(
      validateScenario(a, {
        ...s,
        stationArms: { ...s.stationArms, pilot: 100 * U.inch },
      }),
    ).toContain("Pilot arm is outside the published station range.");
  });
});

describe("scoped flight models", () => {
  it("validates all normalized source and model references", () =>
    expect(validateModels).not.toThrow());
  for (const a of aircraft.filter((a) => a.reference))
    it(`reproduces the ${a.name} fitting point without refitting selected prop efficiency`, () => {
      const engine = engines.find((e) => e.id === a.engineId)!,
        s = defaultScenario(a),
        ref = a.reference!;
      const m = aeroModel(a, engine, s),
        at = atmosphereAt(s.atmosphere, ref.altitudeM);
      const point = solveCruise(a, engine, m, ref.massKg, at, {
        ...s,
        objective: "selected",
        powerFraction: ref.powerFraction,
      });
      expect(point).not.toBeNull();
      expect(point!.speedMs).toBeCloseTo(ref.tasMs, 7);
      expect(point!.powerW / engine.ratedPowerW).toBeCloseTo(
        ref.powerFraction,
        3,
      );
      expect(aeroModel(a, engine, { ...s, propEfficiency: 0.7 }).cd0).toBe(
        m.cd0,
      );
    });
  for (const b of benchmarks)
    it(`compares the independent ${b.aircraftId} ${b.locator} point`, () => {
      const a = aircraft.find((a) => a.id === b.aircraftId)!,
        e = engines.find((e) => e.id === a.engineId)!,
        s = defaultScenario(a);
      const m = aeroModel(a, e, s),
        at = atmosphereAt(s.atmosphere, b.altitudeM);
      const p = solveCruise(a, e, m, b.massKg, at, {
        ...s,
        objective: "selected",
        powerFraction: b.powerFraction,
      });
      expect(p).not.toBeNull();
      if (b.fuelM3s)
        expect(Math.abs(p!.fuelM3s / b.fuelM3s - 1)).toBeLessThan(0.1);
      // A coarse-model regression bound for these selected points, not a claimed full-envelope uncertainty.
      expect(Math.abs(p!.speedMs / b.tasMs - 1)).toBeLessThan(0.1);
    });
  it("supplies turbine defaults while keeping a shaft-power override separate from jet thrust", () => {
    const s = defaultScenario(aircraft[0]),
      at = atmosphereAt(s.atmosphere, 0),
      turbine = engines.find((e) => e.id === "pt6a27")!;
    expect(availablePower(turbine, at, s)).toBeCloseTo(turbine.ratedPowerW, 2);
    expect(fuelFlow(50000, turbine, s)).toBeGreaterThan(0);
    expect(
      availablePower(
        engines.find((e) => e.id === "tj100")!,
        at,
        { ...s, manualPowerW: 50000 },
      ),
    ).toBeNull();
  });
  it("handles no equilibrium, stall scaling, zero-speed and reserve exhaustion", () => {
    const a = aircraft[0],
      e = engines.find((e) => e.id === a.engineId)!,
      s = defaultScenario(a),
      m = aeroModel(a, e, s),
      at = atmosphereAt(s.atmosphere, 0);
    expect(
      solveCruise(a, e, m, a.maxMassKg, at, { ...s, manualPowerW: 1 }),
    ).toBeNull();
    expect(
      stallEAS(a.maxMassKg, a, m, 2) / stallEAS(a.maxMassKg, a, m),
    ).toBeCloseTo(Math.sqrt(2), 10);
    expect(() => requiredPower(0, a.maxMassKg, a, m, at, 0.8)).toThrow(
      /static thrust/,
    );
    const p = solveCruise(a, e, m, a.maxMassKg, at, {
      ...s,
      fuelM3: 0,
      reserveSeconds: 3600,
    });
    expect(p!.rangeM).toBe(0);
    expect(p!.enduranceSeconds).toBe(0);
  });
  it("separates range and endurance objectives, and coordinated turn geometry", () => {
    const a = aircraft[0],
      e = engines.find((e) => e.id === a.engineId)!,
      s = defaultScenario(a),
      m = aeroModel(a, e, s),
      at = atmosphereAt(s.atmosphere, s.altitudeM);
    const range = solveCruise(a, e, m, a.maxMassKg, at, {
        ...s,
        objective: "range",
      }),
      endurance = solveCruise(a, e, m, a.maxMassKg, at, {
        ...s,
        objective: "endurance",
      });
    expect(range).not.toBeNull();
    expect(endurance).not.toBeNull();
    expect(range!.specificRange).toBeGreaterThanOrEqual(
      endurance!.specificRange,
    );
    expect(endurance!.fuelM3s).toBeLessThanOrEqual(range!.fuelM3s);
    expect(turn(100, 60).loadFactor).toBeCloseTo(2, 10);
    expect(turn(100, 0).radiusM).toBe(Infinity);
  });
});

describe("mission integration and scenario persistence", () => {
  it("conserves mass and fuel through a complete trip", () => {
    const a = aircraft[0],
      e = engines.find((e) => e.id === a.engineId)!,
      s = { ...defaultScenario(a), fuelM3: 40 * U.gal };
    const trip = mission(a, e, e, s);
    expect(trip.error).toBeNull();
    expect(trip.summary).not.toBeNull();
    const summary = trip.summary!,
      initial = loading(a, s);
    expect(summary.distanceM).toBeCloseTo(s.missionDistanceM, 6);
    expect(summary.remainingM3 + summary.fuelBurnM3).toBeCloseTo(s.fuelM3, 12);
    expect(summary.landing.massKg).toBeCloseTo(
      initial.massKg - summary.fuelBurnM3 * s.fuelDensityKgM3,
      10,
    );
    for (let i = 1; i < trip.points.length; i++) {
      expect(trip.points[i].fuelBurnM3).toBeGreaterThanOrEqual(
        trip.points[i - 1].fuelBurnM3,
      );
      expect(trip.points[i].timeSeconds).toBeGreaterThanOrEqual(
        trip.points[i - 1].timeSeconds,
      );
    }
  });
  it("rejects a trip too short for climb/descent and a single-point altitude model", () => {
    const a = aircraft[0],
      e = engines.find((e) => e.id === a.engineId)!,
      s = defaultScenario(a);
    expect(mission(a, e, e, { ...s, missionDistanceM: U.nm }).error).toMatch(
      /too short/,
    );
    expect(mission(a, e, e, { ...s, manualPowerW: 100 * U.hp }).error).toMatch(
      /single/,
    );
    expect(
      mission(
        a,
        e,
        engines.find((e) => e.id === "rotax915")!,
        s,
      ).error,
    ).toBeNull();
  });
  it("round-trips exact SI inputs and rejects malformed or stale imports", () => {
    const a = aircraft[0],
      s = defaultScenario(a),
      saved = saveEnvelope(s, "My test");
    expect(decodeScenario(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    expect(() => decodeScenario({ ...saved, modelVersion: "old" })).toThrow(
      /version/,
    );
    expect(() =>
      decodeScenario({ ...saved, scenario: { ...s, altitudeM: null } }),
    ).toThrow();
    expect(() =>
      decodeScenario({ ...saved, scenario: { ...s, manualPowerW: "100" } }),
    ).toThrow();
    expect(() =>
      decodeScenario({
        ...saved,
        scenario: { ...s, stationArms: { pilot: 0 } },
      }),
    ).toThrow();
    expect(saved.modelVersion).toBe(MODEL_VERSION);
  });
});

describe("compressible airspeed and independent climb checks", () => {
  it("converts subsonic CAS/TAS with impact pressure rather than identifying CAS with EAS", () => {
    const weather = defaultScenario(aircraft[0]).atmosphere;
    const sea = atmosphereAt(weather, 0),
      high = atmosphereAt(weather, 8000 * U.ft);
    expect(casToTas(100 * U.knot, sea)).toBeCloseTo(100 * U.knot, 7);
    const tas = casToTas(160 * U.knot, high);
    expect(tasToCas(tas, high)).toBeCloseTo(160 * U.knot, 7);
    expect(tas).toBeLessThan((160 * U.knot) / Math.sqrt(high.densityRatio));
    const a = aircraft.find((a) => a.id === "c172s")!;
    expect(tasToCas(speedLimit(a, high), high) / U.knot).toBeCloseTo(160, 7);
  });
  for (const a of aircraft.filter((a) => a.climbReference))
    it(`reproduces the separate ${a.name} gross-weight climb reference`, () => {
      const e = engines.find((e) => e.id === a.engineId)!,
        s = defaultScenario(a),
        m = aeroModel(a, e, s),
        ref = a.climbReference!;
      const p = bestClimb(
        a,
        e,
        m,
        ref.massKg,
        atmosphereAt(s.atmosphere, ref.altitudeM),
        s,
      )!;
      expect(Math.abs(((p.rateMs - ref.rateMs) / U.ft) * 60)).toBeLessThan(3);
    });
  for (const b of climbBenchmarks)
    it(`checks held-out climb at ${b.altitudeM / U.ft} ft`, () => {
      const a = aircraft.find((a) => a.id === b.aircraftId)!,
        e = engines.find((e) => e.id === a.engineId)!,
        s = defaultScenario(a),
        m = aeroModel(a, e, s);
      const p = bestClimb(
        a,
        e,
        m,
        b.massKg,
        atmosphereAt(s.atmosphere, b.altitudeM),
        s,
      )!;
      expect(Math.abs(p.rateMs / b.rateMs - 1)).toBeLessThan(0.25);
    });
});

it("integrates a trip between independent field elevations", () => {
  const a = aircraft[0],
    e = engines.find((e) => e.id === a.engineId)!;
  const base = defaultScenario(a);
  for (const delta of [-500, 0, 2500]) {
    const s = {
      ...base,
      atmosphere: { ...base.atmosphere, fieldElevationM: 1800 * U.ft },
      destinationElevationM: delta * U.ft,
    };
    const trip = mission(a, e, e, s);
    expect(trip.points[0].altitudeM).toBe(1800 * U.ft);
    const arrival = trip.points.at(-1)!;
    expect(arrival.altitudeM).toBeCloseTo(s.destinationElevationM, 8);
    const cruise = trip.points.filter((p) => p.phase === "Cruise").at(-1)!;
    const dt = (s.altitudeM - arrival.altitudeM) / s.descentRateMs;
    expect(arrival.timeSeconds - cruise.timeSeconds).toBeCloseTo(dt, 7);
    expect(arrival.fuelBurnM3 - cruise.fuelBurnM3).toBeCloseTo(
      dt * trip.summary!.descentFuelM3s,
      10,
    );
    expect(arrival.distanceM).toBeCloseTo(s.missionDistanceM, 5);
    expect(trip.summary!.landing.massKg).toBeCloseTo(arrival.massKg, 8);
  }
  const saved = saveEnvelope(base);
  Reflect.deleteProperty(saved.scenario, "destinationElevationM");
  saved.scenario.atmosphere.fieldElevationM = 800;
  expect(decodeScenario(saved).scenario.destinationElevationM).toBe(800);
  const legacy = {
    ...saved,
    modelVersion: "2026.12.12.6",
    scenario: { ...saved.scenario, destinationDeltaM: -350 },
  };
  expect(decodeScenario(legacy).scenario.destinationElevationM).toBe(450);
  expect(decodeScenario(legacy).scenario).not.toHaveProperty(
    "destinationDeltaM",
  );
});
