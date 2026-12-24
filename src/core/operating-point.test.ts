import { describe, it, expect } from "vitest";
import {
  aircraft,
  engines,
  defaultScenario,
  saveEnvelope,
  decodeScenario,
} from "../data";
import { analyze, manifoldModel, requiredPower, stallEAS } from "./performance";
import { loading } from "./loading";
import { propellerPoint } from "./propeller";
import { mission, tripDefaults } from "./mission";
import { U } from "./units";

const a = aircraft.find((x) => x.id === "rv-7")!;
const engine = engines.find((e) => e.id === a.engineId)!;
const base = defaultScenario(a);
describe("cruise controls", () => {
  it("responds independently to piston RPM and MAP and clips to ambient pressure", () => {
    const s = {
      ...base,
      objective: "controls" as const,
      propRPM: 2300,
      manifoldPressurePa: 19 * U.inHg,
    };
    const r = analyze(a, engine, engine, s).result!;
    const model = manifoldModel(engine, r.at, s);
    expect(model.limit).toBe(r.at.pressurePa);
    expect(r.point!.propeller.rpm).toBeCloseTo(2300);
    expect(r.point!.powerW).toBeCloseTo(
      (r.power! * model.rpmFactor(2300) * s.manifoldPressurePa) / model.limit,
      4,
    );
    for (const patch of [
      { propRPM: 2200 },
      { manifoldPressurePa: 18 * U.inHg },
    ])
      expect(
        analyze(a, engine, engine, { ...s, ...patch }).result!.point!.powerW,
      ).toBeLessThan(r.point!.powerW);
    const capped = analyze(a, engine, engine, {
      ...s,
      manifoldPressurePa: 31 * U.inHg,
    });
    expect(capped.warnings.join(" ")).toContain("manifold pressure");
    expect(capped.result!.point!.powerW).toBeCloseTo(
      r.power! * model.rpmFactor(2300),
      4,
    );
  });
  it("searches adjustable pitch at equal power, holding the torque and RPM limits", () => {
    const s = { ...base, objective: "optimized" as const, powerFraction: 0.6 };
    const r = analyze(a, engine, engine, s).result!,
      point = r.point!,
      best = point.propeller;
    expect(best.state).toBe("Optimized");
    expect(best.powerW).toBeCloseTo(0.6 * engine.ratedPowerW, 5);
    expect(best.pitchDeg).toBeGreaterThanOrEqual(s.propMinPitchDeg);
    expect(best.pitchDeg).toBeLessThanOrEqual(s.propMaxPitchDeg);
    expect(best.rpm * s.reductionRatio).toBeLessThanOrEqual(s.engineMaxRPM);
    expect(best.thrustN * point.speedMs).toBeCloseTo(
      requiredPower(point.speedMs, r.load.massKg, a, r.model, r.at, 1),
      4,
    );
    for (let rpm = 1600; rpm <= 2700; rpm += 50) {
      const test = propellerPoint(
        engine,
        r.at,
        { ...s, propRPM: rpm },
        point.speedMs,
        best.powerW,
        r.power!,
      );
      if (Math.abs(test.powerW - best.powerW) < 1)
        expect(best.thrustN).toBeGreaterThanOrEqual(test.thrustN * 0.999);
    }
    const fixed = propellerPoint(
      engine,
      r.at,
      { ...s, propControl: "fixed" },
      point.speedMs,
      best.powerW,
      r.power!,
      true,
    );
    expect(fixed.pitchDeg).toBe(s.propPitchDeg);
  });
});
describe("automatic trip settings", () => {
  it("starts descent at the selected TAS before losing any altitude", () => {
    for (const s of [
      base,
      { ...base, autoDescentSpeed: false, descentSpeedMs: 145 * U.knot },
      { ...base, destinationElevationM: base.altitudeM - 200 * U.ft },
    ]) {
      const trip = mission(a, engine, engine, s);
      expect(trip.error).toBeNull();
      const i = trip.points.findIndex((p) => p.phase === "Descent");
      expect(i).toBeGreaterThan(0);
      const cruise = trip.points[i - 1];
      expect(cruise.phase).toBe("Cruise");
      expect(trip.points[i]).toEqual({
        ...cruise,
        phase: "Descent",
        tasMs: expect.closeTo(s.descentSpeedMs, 6),
      });
      expect(trip.points[i + 1].altitudeM).toBeLessThan(cruise.altitudeM);
      if (!s.autoDescentSpeed)
        expect(
          trip.points.slice(i).every((p) => p.tasMs === s.descentSpeedMs),
        ).toBe(true);
    }
  });
  it("keeps the last cruise speed when arrival is at cruise altitude", () => {
    const trip = mission(a, engine, engine, {
      ...base,
      destinationElevationM: base.altitudeM,
    });
    expect(trip.error).toBeNull();
    expect(trip.points.some((p) => p.phase === "Descent")).toBe(false);
    expect(trip.points.at(-1)).toEqual({
      ...trip.points.at(-2),
      phase: "Arrival",
    });
  });
  it("sizes fuel by tank and weight and updates climb EAS with weight", () => {
    expect(base.fuelM3).toBeCloseTo(a.fuelCapacityM3, 8);
    const light = tripDefaults(a, engine, engine, {
      ...base,
      fuelM3: 10 * U.gal,
    });
    const r = analyze(a, engine, engine, light).result!;
    expect(light.climbSpeedEASMs).toBeLessThan(base.climbSpeedEASMs);
    expect(light.climbSpeedEASMs).toBeGreaterThanOrEqual(
      1.2 *
        stallEAS(
          loading(a, light, light.fuelM3 - light.taxiFuelM3).massKg,
          a,
          r.model,
        ),
    );
    const reduced = defaultScenario({
      ...a,
      fuelCapacityM3: a.fuelCapacityM3 * 10,
    });
    expect(loading(a, reduced).massKg).toBeLessThan(a.maxMassKg);
  });
  it("uses descent TAS and wind in the distance budget and keeps manual settings", () => {
    const faster = tripDefaults(a, engine, engine, {
      ...base,
      descentRateMs: base.descentRateMs * 1.5,
      windMs: 5,
    });
    expect(faster.descentSpeedMs).toBeGreaterThan(base.descentSpeedMs);
    expect(faster.descentFuelM3s).toBeLessThan(base.descentFuelM3s);
    const trip = mission(a, engine, engine, faster);
    expect(trip.error).toBeNull();
    const end = trip.points.at(-1)!;
    expect(end.tasMs).toBeLessThan(faster.descentSpeedMs);
    const fixed = mission(a, engine, engine, {
      ...faster,
      autoDescentSpeed: false,
    });
    const last = fixed.points.at(-1)!,
      first = fixed.points.find((p) => p.phase === "Descent")!;
    const horizontal = Math.sqrt(last.tasMs ** 2 - faster.descentRateMs ** 2);
    expect(last.distanceM - first.distanceM).toBeCloseTo(
      (horizontal + 5) * (last.timeSeconds - first.timeSeconds),
      5,
    );
    const manual = {
      ...faster,
      autoDescentSpeed: false,
      autoDescentFuel: false,
      autoClimbSpeed: false,
      descentRateMs: 2,
    };
    expect(tripDefaults(a, engine, engine, manual)).toEqual(manual);
    expect(decodeScenario(saveEnvelope(manual)).scenario).toEqual(manual);
  });
  it("upgrades previously saved overrides without discarding the pilot's custom flow", () => {
    const saved = saveEnvelope({ ...base, descentFuelM3s: (6 * U.gal) / 3600 });
    for (const key of [
      "ratedManifoldPa",
      "manifoldPressurePa",
      "descentSpeedMs",
      "autoClimbSpeed",
      "autoDescentSpeed",
      "autoDescentFuel",
    ])
      Reflect.deleteProperty(saved.scenario, key);
    const s = decodeScenario(saved).scenario;
    expect(s.autoDescentFuel).toBe(false);
    expect(s.descentFuelM3s).toBeCloseTo((6 * U.gal) / 3600, 10);
    expect(s.autoDescentSpeed).toBe(true);
  });
});
