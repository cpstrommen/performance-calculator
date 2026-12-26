import { describe, expect, it } from "vitest";
import {
  aircraft,
  engines,
  defaultScenario,
  decodeScenario,
  saveEnvelope,
} from "../data";
import schedules from "../../data/flaps.json";
import { flapEffects, flapProfile, flapLimit } from "./flaps";
import { analyze, aeroModel, speedLimit, stallEAS } from "./performance";
import { casToTas } from "./atmosphere";
import { hasStockTable, runway, runwayDefaults } from "./runway";
import { dragChange } from "./drag";
import { limitDefaults, loadDiagram } from "./maneuver";
import { tripDefaults } from "./mission";
import { U } from "./units";

function setup(id: string, flapPosition = "auto") {
  const a = aircraft.find((x) => x.id === id)!;
  const engine = engines.find((x) => x.id === a.engineId)!;
  const s = { ...defaultScenario(a), flapPosition };
  return { a, engine, stock: engine, s };
}
describe("airframe flap settings", () => {
  it("covers every selectable airframe once, with ordered travel and matching speed limits", () => {
    expect(schedules.flatMap((p) => p.aircraft).sort()).toEqual(
      aircraft.map((a) => a.id).sort(),
    );
    for (const p of schedules) {
      if (p.vfeKcas) expect(p.vfeKcas).toHaveLength(p.positions.length);
      if (p.labels) expect(p.labels).toHaveLength(p.positions.length);
      const { positions } = flapProfile(p.aircraft[0]);
      expect(new Set(positions.map((p) => p.id)).size).toBe(positions.length);
      for (let i = 1; i < positions.length; i++) {
        expect(positions[i].drag).toBeGreaterThan(positions[i - 1].drag);
        expect(positions[i].lift).toBeGreaterThan(positions[i - 1].lift);
        if (positions[i].vfeKcas !== undefined)
          expect(positions[i].vfeKcas).toBeGreaterThan(0);
      }
    }
    expect(flapProfile("c120").positions).toHaveLength(1);
  });
  it("preserves clean calibration, applies the stall ratio and converts VFE at altitude", () => {
    const { a, engine, s } = setup("c172s");
    const r = analyze(a, engine, engine, s).result!;
    const full = { ...s, flapPosition: "30" };
    const m = aeroModel(a, engine, full);
    expect(m.cd0 - r.model.cd0).toBeCloseTo(0.06, 9);
    expect(m.inducedK).toBe(r.model.inducedK);
    expect(
      stallEAS(a.maxMassKg, a, m) / stallEAS(a.maxMassKg, a, r.model),
    ).toBeCloseTo(48 / 53, 9);
    expect(flapLimit(s)).toBe(Infinity);
    expect(speedLimit(a, r.at, full)).toBeCloseTo(
      casToTas(85 * U.knot, r.at),
      8,
    );
    expect(limitDefaults(a, full).positive).toBe(3);
    const configured = analyze(a, engine, engine, full).result!;
    const vn = loadDiagram(a, configured, limitDefaults(a, full), full);
    expect(vn.upper).toBeCloseTo(vn.vfe, 6);
    expect(vn.vfe).toBeLessThan(vn.vne);
    expect(vn.rows.at(-1)!.speed).toBeCloseTo(vn.vfe, 6);
    expect(limitDefaults(a, { ...s, flapPosition: "10" }).flapSpeed).toBe(
      107 * U.knot,
    );
    expect(flapEffects({ ...s, flapPosition: "up" }).drag).toBe(0);
  });
  it("uses the configured polar for cruise, glide and automatic trip defaults without doubling drag changes", () => {
    const job = setup("rv-7", "10");
    const { a, engine, s } = job;
    const clean = { ...s, flapPosition: "auto" };
    const r = analyze(a, engine, engine, s).result!;
    const baseline = analyze(a, engine, engine, clean).result!;
    expect(r.point!.speedMs).toBeLessThan(baseline.point!.speedMs);
    expect(r.glide.ratio).toBeLessThan(baseline.glide.ratio);
    expect(tripDefaults(a, engine, engine, s).descentSpeedMs).not.toBeCloseTo(
      tripDefaults(a, engine, engine, clean).descentSpeedMs,
      4,
    );
    const change = dragChange(job, r, 0.001)!;
    expect(change.cd0Override).toBeCloseTo(baseline.model.cd0 + 0.001, 9);
    expect(flapLimit(s)).toBe(Infinity);
  });
  it("matches runway tables independently for the two ends", () => {
    const takeoff = setup("c172s", "10"),
      landing = setup("c172s", "30");
    expect(hasStockTable(takeoff, "departure")).toBe(true);
    expect(hasStockTable(takeoff, "arrival")).toBe(false);
    expect(hasStockTable(landing, "departure")).toBe(false);
    expect(hasStockTable(landing, "arrival")).toBe(true);
    const strip = runwayDefaults().arrival;
    const up = runway(setup("c172s", "up"), "arrival", strip, 950);
    const mid = runway(setup("c172s", "20"), "arrival", strip, 950);
    expect(mid.published).toBe(false);
    expect(mid.roll).toBeLessThan(up.roll);
  });
  it("restores old scenarios and rejects detents from a different aircraft", () => {
    const { s } = setup("c172s", "20");
    const saved = saveEnvelope(s);
    expect(decodeScenario(saved).scenario.flapPosition).toBe("20");
    const legacy = JSON.parse(JSON.stringify(saved));
    delete legacy.scenario.flapPosition;
    expect(decodeScenario(legacy).scenario.flapPosition).toBe("auto");
    expect(() =>
      decodeScenario(saveEnvelope({ ...s, flapPosition: "25" })),
    ).toThrow(/flap position/);
  });
});
