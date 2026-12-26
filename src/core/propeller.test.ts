import { describe, it, expect } from "vitest";
import {
  aircraft,
  engines,
  defaultScenario,
  decodeScenario,
  saveEnvelope,
} from "../data";
import { atmosphereAt } from "./atmosphere";
import {
  analyze,
  availablePower,
  aeroModel,
  solveCruise,
  bestClimb,
  validateScenario,
} from "./performance";
import { propellers, propDefaults, propellerPoint } from "./propeller";
import { rankedPropellers } from "./selection";
import { U } from "./units";
const a = aircraft[0],
  e = engines.find((e) => e.id === a.engineId)!,
  s = defaultScenario(a),
  at = atmosphereAt(s.atmosphere, s.altitudeM);
describe("propeller and engine controls", () => {
  it("keeps every propeller available for every engine and ranks documented pairings first", () => {
    for (const engine of engines) {
      const ranked = rankedPropellers(engine, a);
      expect(new Set(ranked.map((p) => p.id))).toEqual(
        new Set(propellers.map((p) => p.id)),
      );
      const documented = ranked.filter((p) => p.engines.includes(engine.id));
      expect(ranked.slice(0, documented.length)).toEqual(documented);
    }
  });
  it("holds RPM by changing blade pitch as speed and power change", () => {
    const p = propellerPoint(
      e,
      at,
      s,
      75,
      0.55 * e.ratedPowerW,
      availablePower(e, at, s)!,
    );
    const faster = propellerPoint(
      e,
      at,
      s,
      85,
      0.55 * e.ratedPowerW,
      availablePower(e, at, s)!,
    );
    const more = propellerPoint(
      e,
      at,
      s,
      75,
      0.65 * e.ratedPowerW,
      availablePower(e, at, s)!,
    );
    expect(p.state).toBe("Governing");
    expect(p.rpm).toBe(s.propRPM);
    expect(faster.rpm).toBe(p.rpm);
    expect(faster.pitchDeg).toBeGreaterThan(p.pitchDeg);
    expect(more.pitchDeg).toBeGreaterThan(p.pitchDeg);
    expect(p.powerW).toBeCloseTo(0.55 * e.ratedPowerW, 4);
  });
  it("changes efficiency and cruise speed when governed RPM changes without refitting the airframe", () => {
    const lower = { ...s, propRPM: 2200 };
    const first = analyze(a, e, e, s).result!,
      second = analyze(a, e, e, lower).result!;
    expect(first.point).toBeTruthy();
    expect(second.point).toBeTruthy();
    expect(second.point!.propeller.rpm).toBe(2200);
    expect(
      Math.abs(first.point!.speedMs - second.point!.speedMs),
    ).toBeGreaterThan(0.01);
    expect(second.model.cd0).toBe(first.model.cd0);
  });
  it("couples fixed-pitch RPM to power and manual variable-pitch RPM to blade angle", () => {
    const f = {
      ...s,
      ...propDefaults(
        propellers.find((p) => p.id === "sensenich-71-85")!,
        e,
      ),
    };
    const p = propellerPoint(e, at, f, 60, 0.45 * e.ratedPowerW),
      more = propellerPoint(e, at, f, 60, 0.65 * e.ratedPowerW);
    expect(more.rpm).toBeGreaterThan(p.rpm);
    expect(p.state).toBe("Fixed pitch");
    const fine = propellerPoint(
      e,
      at,
      { ...f, propControl: "variable-pitch", propPitchDeg: 23 },
      60,
      0.5 * e.ratedPowerW,
    );
    const coarse = propellerPoint(
      e,
      at,
      { ...f, propControl: "variable-pitch", propPitchDeg: 30 },
      60,
      0.5 * e.ratedPowerW,
    );
    expect(coarse.rpm).toBeLessThan(fine.rpm);
    expect(coarse.state).toBe("Pitch selected");
  });
  it("respects fine/coarse stops and shaft RPM bounds without compatibility gates", () => {
    const p = propellerPoint(
      e,
      at,
      { ...s, propMinPitchDeg: 40, propMaxPitchDeg: 50 },
      50,
      0.4 * e.ratedPowerW,
    );
    expect(p.state).toBe("Fine stop");
    expect(p.pitchDeg).toBe(40);
    const q = propellerPoint(
      e,
      at,
      { ...s, propMinPitchDeg: 5, propMaxPitchDeg: 10 },
      85,
      0.65 * e.ratedPowerW,
    );
    expect(["Coarse stop", "RPM limit"]).toContain(q.state);
    expect(q.rpm).toBeLessThanOrEqual(s.engineMaxRPM / s.reductionRatio);
  });
  it("returns finite thrust at zero airspeed and satisfies dimensional efficiency and torque limits", () => {
    for (const prop of propellers) {
      const controls = { ...s, ...propDefaults(prop, e) };
      for (const speed of [0, 30, 60, 90]) {
        const p = propellerPoint(e, at, controls, speed, 0.65 * e.ratedPowerW);
        expect(Number.isFinite(p.thrustN)).toBe(true);
        expect(p.powerW).toBeGreaterThanOrEqual(0);
        expect(p.powerW).toBeLessThanOrEqual(0.65 * e.ratedPowerW + 1e-4);
        expect(p.efficiency).toBeGreaterThanOrEqual(0);
        expect(p.efficiency).toBeLessThanOrEqual(0.94 + 1e-9);
        if (p.powerW > 0)
          expect(p.efficiency).toBeCloseTo((p.thrustN * speed) / p.powerW, 8);
      }
    }
  });
  it("uses the selected propeller geometry in cruise without refitting the airframe", () => {
    const first = analyze(a, e, e, s).result!;
    const other = propellers.find((p) => p.id === "whirlwind300-72")!;
    const changed = analyze(a, e, e, {
      ...s,
      ...propDefaults(other, e),
    }).result!;
    expect(changed.model.cd0).toBe(first.model.cd0);
    expect(changed.point).not.toBeNull();
    expect(
      Math.abs(changed.point!.speedMs - first.point!.speedMs),
    ).toBeGreaterThan(0.01);
    expect(
      Math.abs(
        changed.point!.propeller.pitchDeg - first.point!.propeller.pitchDeg,
      ),
    ).toBeGreaterThan(0.1);
  });
  it("feeds propeller selection into climb as well as cruise", () => {
    const model = aeroModel(a, e, s),
      mass = analyze(a, e, e, s).result!.load.massKg;
    const slower = { ...s, propRPM: 1800 };
    const original = bestClimb(a, e, model, mass, at, s)!,
      changed = bestClimb(a, e, model, mass, at, slower)!;
    expect(Math.abs(original.rateMs - changed.rateMs)).toBeGreaterThan(0.01);
    const point = solveCruise(a, e, model, mass, at, s)!;
    expect(Math.abs(point.climbMs)).toBeLessThan(0.00001);
  });
  it("preserves the propeller settings in scenarios and migrates previous saved scenarios", () => {
    const saved = saveEnvelope({
      ...s,
      propControl: "variable-pitch",
      propPitchDeg: 29,
    });
    expect(decodeScenario(saved).scenario.propPitchDeg).toBe(29);
    const legacy = { ...s } as Record<string, unknown>;
    for (const key of Object.keys(propDefaults(propellers[0], e)))
      delete legacy[key];
    const old = decodeScenario({
      schemaVersion: 1,
      modelVersion: "2026.12.12.2",
      name: "Earlier scenario",
      scenario: legacy,
    });
    expect(old.schemaVersion).toBe(2);
    expect(old.scenario.propellerId).toBe(a.defaultPropellerId);
    expect(old.scenario.powerFraction).toBe(s.powerFraction);
  });
  it("validates invalid drive and pitch inputs before solving", () => {
    for (const patch of [
      { propDiameterM: NaN },
      { reductionRatio: 0 },
      { propMinPitchDeg: 51, propMaxPitchDeg: 50 },
      { propellerId: "unknown" },
      { propRPM: 0 },
    ])
      expect(validateScenario(a, { ...s, ...patch }).length).toBeGreaterThan(0);
  });
  it("holds TSIO continuous power to the sourced critical altitude and lapses above it", () => {
    for (const id of ["tsio520-d", "tsio550-c", "tsio550-g"]) {
      const engine = engines.find((e) => e.id === id)!;
      const critical = engine.criticalAltitudeM!;
      expect(
        availablePower(engine, atmosphereAt(s.atmosphere, 0), s),
      ).toBeCloseTo(engine.ratedPowerW, 6);
      expect(
        availablePower(engine, atmosphereAt(s.atmosphere, critical), s),
      ).toBeCloseTo(engine.ratedPowerW, 5);
      expect(
        availablePower(
          engine,
          atmosphereAt(s.atmosphere, critical + 2000 * U.ft),
          s,
        ),
      ).toBeLessThan(engine.ratedPowerW);
    }
  });
});
