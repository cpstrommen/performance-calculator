import { describe, expect, it } from "vitest";
import {
  aircraft,
  engines,
  defaultScenario,
  decodeScenario,
  saveEnvelope,
} from "../data";
import {
  grid,
  refineBand,
  optimizeRow,
  optimum,
  goals,
  type Goal,
  type Search,
} from "./optimization";
import { atmosphereAt, windAt, isa } from "./atmosphere";
import { polarData } from "./polar";
import { analyze, requiredPower } from "./performance";
import { planTrip, tripDefaults } from "./mission";
import { propulsionAt } from "./propulsion";
import { bladeDistribution } from "./propeller";
import { U } from "./units";
import { diversion, windTriangle, flowProperties, verticalPlan } from "./e6b";
const a = aircraft[0],
  engine = engines.find((e) => e.id === a.engineId)!,
  s = defaultScenario(a);
const job: Search = {
  a,
  engine,
  stock: engine,
  s,
  goal: "nmPerFuel",
  deadlineMin: 360,
  levels: [s.altitudeM],
  powers: [0.6],
  vary: { altitude: false, power: false, propeller: false, mixture: false },
};
const row = (patch: Partial<Search> = {}) =>
  optimizeRow({ ...job, ...patch }, s.altitudeM)[0];
describe("regression against f69dbd4", () => {
  it.each([
    ["rv-7", 92.493546887, 12.913303187, 1.235516346e-5],
    ["c172s", 64.286007153, 12.168940468, 1.111835428e-5],
    ["m20e", 81.479730897, 15.04517116, 1.14324517e-5],
    ["pa46-500tp", 103.68956003, 15.935395275, 4.329459694e-5],
    ["pa44-180", 81.66897142, 12.44613143, 2.223929423e-5],
  ] as const)(
    "preserves %s cruise and glide and closes the force and power balances",
    (id, tas, glide, flow) => {
      const plane = aircraft.find((r) => r.id === id)!,
        e = engines.find((r) => r.id === plane.engineId)!,
        state = defaultScenario(plane);
      const r = analyze(plane, e, e, state).result!;
      expect(r.point?.speedMs).toBeCloseTo(tas, 6);
      expect(r.glide.ratio).toBeCloseTo(glide, 6);
      expect(r.point?.fuelM3s).toBeCloseTo(flow, 12);
      const polar = polarData(plane, e, state, r);
      const sample = polar.rows[40];
      expect(sample.drag).toBeCloseTo(sample.parasite + sample.induced, 6);
      expect(sample.power).toBeCloseTo(
        requiredPower(sample.speed, r.load.massKg, plane, r.model, r.at, 1),
        6,
      );
      expect(polar.minimum.power).toBeLessThanOrEqual(
        Math.min(...polar.rows.map((x) => x.power)) + 1e-5,
      );
      for (const speed of [0, tas]) {
        const p = propulsionAt(e, state, r.at, speed)!;
        const stations = bladeDistribution(state, r.at, p);
        expect(stations).toHaveLength(12);
        expect(stations.reduce((sum, d) => sum + d.thrustN, 0)).toBeCloseTo(
          p.thrustN,
          7,
        );
        expect(stations.reduce((sum, d) => sum + d.torqueNm, 0)).toBeCloseTo(
          p.propTorqueNm,
          7,
        );
        expect(stations[11].mach).toBeGreaterThan(stations[0].mach);
      }
    },
  );
});
describe("independent cruise search", () => {
  it("holds off-grid requests when locked and uses even 5% steps when searching", () => {
    const active = { ...s, altitudeM: 2451 };
    for (const altitude of [true, false])
      for (const power of [true, false]) {
        const axes = grid(
          active,
          0.735,
          { ...job.vary, altitude, power },
          0,
          3000,
          500,
        )!;
        expect(axes.levels).toContain(active.altitudeM);
        expect(axes.powers).toEqual(
          power ? Array.from({ length: 17 }, (_, i) => (i + 4) / 20) : [0.735],
        );
        expect(axes.levels.length).toBe(altitude ? 8 : 1);
        expect(axes.powers.length).toBe(power ? 17 : 1);
      }
    expect(
      grid(s, 0.5, { ...job.vary, altitude: true }, 500, 50, 200),
    ).toBeNull();
  });
  it("refines the inspected altitude on both edges and keeps a bounded search", () => {
    const high = 25000 * U.ft;
    for (const center of [0, 12550 * U.ft, high]) {
      const finer = refineBand(0, high, center, 3000 * U.ft, false)!;
      const axes = grid(
        s,
        0.7,
        { ...job.vary, altitude: true },
        finer.low,
        finer.high,
        finer.step,
      )!;
      expect(axes.levels.length).toBeLessThanOrEqual(12);
      expect(axes.levels.some((z) => Math.abs(z - center) < 1e-6)).toBe(true);
      expect(axes.levels.every((z) => z >= 0 && z <= high + 1e-6)).toBe(true);
    }
    expect(refineBand(0, high, 0, 100 * U.ft, false)).toBeNull();
  });
  it("honors a manual calibration, installation mass and a nonzero departure elevation", () => {
    const modified = {
      ...s,
      emptyMassKg: s.emptyMassKg + 10,
      emptyCGM: s.emptyCGM - 0.005,
      bsfcLbHpHr: 0.49,
      atmosphere: { ...s.atmosphere, fieldElevationM: 500 },
    };
    const point = row({ s: modified }).best!;
    const next = { ...modified, ...point.patch };
    expect(next.emptyMassKg).toBe(modified.emptyMassKg);
    expect(next.bsfcLbHpHr).toBe(0.49);
    expect(next.propRPM).toBe(modified.propRPM);
    expect(point.speed).toBeCloseTo(
      analyze(a, engine, engine, next).result!.point!.speedMs,
    );
    expect(point.nmPerFuel).toBeCloseTo(point.speed / (point.flow * U.nm), 10);
  });
  it("searches mixture or propeller without changing the other", () => {
    const rich = { ...s, mixture: "rich" as const, bsfcLbHpHr: 0.6 };
    const mix = row({ s: rich, vary: { ...job.vary, mixture: true } }).best!;
    expect(mix.mixture).toBe("economy");
    expect(mix.propellerId).toBe(s.propellerId);
    const prop = row({ s: rich, vary: { ...job.vary, propeller: true } }).best!;
    expect(prop.mixture).toBe("rich");
    expect(prop.value).toBeGreaterThanOrEqual(row({ s: rich }).best!.value);
    expect(rich.mixture).toBe("rich");
  });
  it.each(Object.keys(goals) as Goal[])(
    "reproduces %s after applying the cell",
    (goal) => {
      const cell = row({ goal });
      expect(cell.issue).toBeNull();
      const p = cell.best!;
      expect(Number.isFinite(p.value)).toBe(true);
      const next = tripDefaults(a, engine, engine, { ...s, ...p.patch });
      const direct = analyze(a, engine, engine, next).result!.point!;
      expect(p.speed).toBeCloseTo(direct.speedMs, 8);
      expect(p.flow).toBeCloseTo(direct.fuelM3s, 12);
      if (goal.startsWith("trip")) {
        const trip = planTrip(
          a,
          engine,
          engine,
          goal === "tripRange" ? { ...next, missionDistanceM: p.value } : next,
        ).summary!;
        if (goal === "tripNmPerFuel")
          expect(p.value).toBeCloseTo(
            trip.distanceM / U.nm / trip.fuelBurnM3,
            8,
          );
        expect(p.burn).toBeCloseTo(trip.fuelBurnM3, 10);
        expect(p.seconds).toBeCloseTo(trip.timeSeconds, 5);
      }
    },
  );
  it("keeps CG and time conflicts inspectable but excludes them from recommendations", () => {
    const cg = row({ s: { ...s, emptyCGM: s.emptyCGM + 1 } });
    expect(cg.best).toBeTruthy();
    expect(cg.issue).toMatch(/CG/);
    const late = row({ goal: "tripDeadline", deadlineMin: 1 });
    expect(late.issue).toMatch(/time/);
    expect(optimum([cg, late], "nmPerFuel")).toBeNull();
    expect(() => row({ s: { ...s, manualPowerW: 90000 } })).toThrow(/manual/);
    expect(() => row({ s: { ...s, manualFuelM3s: 0.00001 } })).toThrow(
      /manual/,
    );
  });
});
describe("weather levels", () => {
  const layers = [
    { altitudeM: 1000, temperatureC: 8.5, windMs: 10 },
    { altitudeM: 3000, temperatureC: -4.5, windMs: -10 },
  ];
  const profile = { ...s, atmosphere: { ...s.atmosphere, layers } };
  it("migrates the previous release without inventing a weather profile", () => {
    const saved = saveEnvelope(s);
    const old = { ...saved, modelVersion: "2026.12.24.1" };
    const migrated = decodeScenario(old).scenario;
    expect(migrated.atmosphere.layers ?? []).toEqual([]);
    expect(migrated.stationMasses).toEqual(s.stationMasses);
    expect(windAt(migrated, migrated.altitudeM)).toBe(s.windMs);
  });
  it("round trips through scenario JSON, interpolates and resumes the lapse rate", () => {
    expect(decodeScenario(saveEnvelope(profile)).scenario.atmosphere).toEqual(
      profile.atmosphere,
    );
    expect(windAt(profile, 500)).toBe(5);
    expect(windAt(profile, 2000)).toBe(0);
    expect(windAt(profile, 5000)).toBe(-10);
    for (const h of [1000, 2000, 3000, 5000])
      expect(atmosphereAt(profile.atmosphere, h).pressurePa).toBeCloseTo(
        isa(h).pressurePa,
        6,
      );
  });
  it("integrates isothermal layers and rejects duplicate or malformed input levels", () => {
    const at = atmosphereAt(
      { ...s.atmosphere, layers: [{ ...layers[0], temperatureC: 15 }] },
      1000,
    );
    expect(at.pressurePa).toBeCloseTo(
      101325 * Math.exp((-U.g * 1000) / (287.05287 * 288.15)),
      6,
    );
    expect(() =>
      decodeScenario(
        saveEnvelope({
          ...profile,
          atmosphere: { ...s.atmosphere, layers: [layers[0], layers[0]] },
        }),
      ),
    ).toThrow();
    expect(() =>
      atmosphereAt(
        { ...s.atmosphere, layers: [{ ...layers[0], windMs: NaN }] },
        0,
      ),
    ).toThrow();
  });
  it("changes mission time and distance per fuel volume while preserving the still-air solution", () => {
    const tailwind = {
      ...s,
      atmosphere: { ...s.atmosphere, layers: [layers[0]] },
    };
    const base = row({ goal: "tripTime" }).best!,
      wind = row({ goal: "tripTime", s: tailwind }).best!;
    expect(wind.speed).toBeCloseTo(base.speed);
    expect(wind.seconds!).toBeLessThan(base.seconds!);
    expect(wind.nmPerFuel).toBeGreaterThan(base.nmPerFuel);
  });
});
describe("E6B", () => {
  it("wraps headings, rejects impossible tracks and resolves runway components", () => {
    expect(windTriangle(120, 100, 0, 0, 180)?.vector?.heading).toBe(120);
    const cross = windTriangle(350, 100, 80, 50, 350)!;
    expect(cross.vector!.heading).toBeCloseTo(20);
    expect(cross.runway.cross).toBeCloseTo(50);
    expect(cross.vector!.ground).toBeCloseTo(Math.sqrt(7500));
    expect(windTriangle(0, 50, 90, 70, 90)?.vector).toBeNull();
    expect(windTriangle(0, 50, 0, 70, 90)?.vector).toBeNull();
    expect(windTriangle(0, NaN, 0, 0, 0)).toBeNull();
  });
  it("distinguishes equal time, fuel limits and route geometry", () => {
    const result = diversion(600, 100, 50, 50, 10, 1, 1)!;
    expect(result.equalDistance).toBe(300);
    expect(result.returnLimit).toBeCloseTo(300);
    expect(result.range).toBe(900);
    expect(diversion(500, 0, 50, 50, 20, 1, 1)).toBeNull();
    const path = verticalPlan(1500, 500, 100, 20000, 5)!;
    expect(path.requiredRate).toBe(5);
    expect(path.startDistance).toBe(20000);
    expect(path.gradient).toBe(0.05);
  });
  it("reports equivalent speed and dynamic pressure at sea level", () => {
    const flow = flowProperties(100, 1.225, 288.15, 1);
    expect(flow.eas).toBe(100);
    expect(flow.dynamicPressure).toBeCloseTo(6125);
    expect(flow.reynolds / 1e6).toBeCloseTo(6.85, 1);
  });
});
