import { dragChange, targetDrag } from "./drag";
import { describe, it, expect } from "vitest";
import { aircraft, engines, defaultScenario } from "../data";
import { U } from "./units";
import {
  analyze,
  cruiseAtAltitude,
  requiredPower,
  solveCruise,
} from "./performance";
import { optimizeRow, optimum } from "./optimization";
import { planTrip, tripDefaults, missionRange } from "./mission";
import {
  runwayDefaults,
  runwayConditions,
  hasStockTable,
  pohDistances,
  runway,
  assess,
  runwayWeight,
  endMass,
} from "./runway";
import {
  overlayJob,
  refinePayload,
  payloadCases,
  payloadRow,
  fuelPathOK,
} from "./payload";
import { polarData } from "./polar";
import {
  maneuverPoint,
  turnGeometry,
  loadDiagram,
  limitDefaults,
  energyGrid,
  contours,
} from "./maneuver";
import {
  driftDown,
  twinPoint,
  failedArea,
  crossing,
  type Failure,
} from "./twin";
import { envelopeAircraft } from "../tools/aircraft";
import twins from "../../data/piston-twins.json";
import books from "../../data/runway-tables.json";
function setup(id = "rv-7") {
  const a = aircraft.find((p) => p.id === id)!;
  const engine = engines.find((e) => e.id === a.engineId)!;
  const s = defaultScenario(a);
  return { a, s, engine, stock: engine };
}
const rv = setup(),
  sky = setup("c172s");
const strips = runwayDefaults();
describe("runway model selection and reference distances", () => {
  it("keeps the integrated pressure during a temperature sweep unless local QNH is supplied", () => {
    const s = {
      ...sky.s,
      destinationElevationM: 1800,
      atmosphere: {
        ...sky.s.atmosphere,
        layers: [{ altitudeM: 2000, temperatureC: 12, windMs: 0 }],
      },
    };
    const strip = strips.arrival;
    const base = runwayConditions(s, "arrival", strip);
    const warmer = runwayConditions(s, "arrival", {
      ...strip,
      temperature: base.temperature + 5,
    });
    expect(warmer.at.pressurePa).toBe(base.at.pressurePa);
    expect(warmer.at.densityAltitudeM).toBeGreaterThan(
      base.at.densityAltitudeM,
    );
    const local = runwayConditions(s, "arrival", { ...strip, qnh: 100000 });
    expect(local.at.pressurePa).not.toBe(base.at.pressurePa);
    expect(local.temperature).toBe(base.temperature);
    for (const bad of [{ heading: -1 }, { from: 361 }, { temperature: NaN }])
      expect(
        assess(rv, "departure", { ...strips.departure, ...bad }).result,
      ).toBeNull();
  });
  it("carries effective governor settings through the matrix, polar and runway selection", () => {
    const { a, engine, stock } = sky;
    const s = { ...sky.s, objective: "controls" as const, propRPM: 2350 };
    expect(s.propControl).toBe("fixed");
    expect(hasStockTable({ ...sky, s: { ...s, propRPM: sky.s.propRPM } })).toBe(
      false,
    );
    const r = analyze(a, stock, engine, s).result!;
    const cell = optimizeRow(
      {
        ...sky,
        s,
        goal: "speed",
        deadlineMin: 180,
        levels: [s.altitudeM],
        powers: [r.point!.requestedFraction],
        vary: {
          altitude: false,
          power: false,
          mixture: false,
          propeller: false,
        },
      },
      s.altitudeM,
    )[0];
    expect(cell.best!.patch.propControl).toBe("constant-speed");
    expect(cell.best!.speed).toBeCloseTo(r.point!.speedMs, 7);
    const applied = { ...s, ...cell.best!.patch };
    expect(polarData(a, engine, s, r).rows[40].thrust).toBeCloseTo(
      polarData(a, engine, applied, r).rows[40].thrust!,
      7,
    );
    expect(s.propControl).toBe("fixed");
  });
  it("uses the unmodified 172S configuration and recognizes propeller changes", () => {
    expect(hasStockTable(sky)).toBe(true);
    expect(
      hasStockTable({
        ...sky,
        s: { ...sky.s, propPitchDeg: sky.s.propPitchDeg + 1 },
      }),
    ).toBe(false);
    expect(hasStockTable({ ...sky, engine: rv.engine })).toBe(false);
    expect(hasStockTable(rv)).toBe(false);
    expect(assess(sky, "arrival", strips.arrival).result).toBeNull();
    expect(assess(sky, "departure", strips.departure).result?.published).toBe(
      true,
    );
  });
  it("reproduces all source table nodes, a midpoint, wind and grass increments", () => {
    for (const [id, book] of Object.entries(books)) {
      expect(hasStockTable(setup(id))).toBe(true);
      const max = Math.max(...Object.keys(book.takeoff).map(Number));
      for (const [weight, rows] of Object.entries({
        ...book.takeoff,
        landing: book.landing,
      })) {
        const landing = weight === "landing";
        rows.forEach((line, h) => {
          for (let i = 0; i < 5; i++) {
            if (line[2 * i] === null) {
              expect(() =>
                pohDistances("departure", max, h * 1000, i * 10, 0, false, id),
              ).toThrow(/omits/);
              continue;
            }
            const point = pohDistances(
              landing ? "arrival" : "departure",
              landing ? max : Number(weight),
              1000 * h,
              10 * i,
              0,
              false,
              id,
            );
            expect(point.roll / U.ft).toBeCloseTo(line[2 * i]!, 7);
            expect(point.total / U.ft).toBeCloseTo(line[2 * i + 1]!, 7);
          }
        });
      }
    }
    expect(() =>
      pohDistances("departure", 2400, 7500, 32, 0, false, "c172r"),
    ).toThrow(/omits/);
    expect(
      pohDistances("departure", 2400, 8000, 30, 0, false, "c172r").total / U.ft,
    ).toBeCloseTo(4775);
    expect(
      pohDistances("arrival", 1500, 0, 0, 0, false, "c152").total / U.ft,
    ).toBeCloseTo(1160);
    const mid = pohDistances("departure", 2475, 500, 5, 0, false);
    expect(mid.roll / U.ft).toBeCloseTo(
      (860 + 925 + 940 + 1010 + 745 + 800 + 810 + 875) / 8,
    );
    expect(
      pohDistances("arrival", 2230, 0, 0, 9, true).total / U.ft,
    ).toBeCloseTo(0.9 * (1290 + 0.45 * 545));
    expect(
      pohDistances("departure", 2100, 0, 0, -2, false).total / U.ft,
    ).toBeCloseTo(1.1 * 1055);
    expect(() => pohDistances("arrival", 2550, 9000, 20, 0, false)).toThrow();
    expect(() => pohDistances("departure", 2550, 0, -10, 0, false)).toThrow();
    expect(() => pohDistances("departure", 2550, 0, 0, -11, false)).toThrow();
    expect(runwayWeight(sky, "arrival", strips.arrival)).toBeNull();
  });
  it("follows mass, wind, margin, braking, slope and field conditions", () => {
    const m = endMass(rv, "departure")!;
    const take = (change = {}) =>
      runway(rv, "departure", { ...strips.departure, ...change }, m);
    const clean = take();
    expect(clean.total).toBeGreaterThan(clean.roll);
    expect(take({ wind: 5 }).roll).toBeLessThan(clean.roll);
    expect(take({ slope: 1 }).roll).toBeGreaterThan(clean.roll);
    expect(take({ margin: 20 }).planned).toBeCloseTo(1.2 * clean.total);
    expect(take({ from: 90, wind: 10 }).cross).toBeCloseTo(10);
    expect(
      runway(rv, "departure", strips.departure, 0.95 * m).roll,
    ).toBeLessThan(clean.roll);
    expect(
      runway(rv, "arrival", { ...strips.arrival, friction: 0.15 }, m).roll,
    ).toBeGreaterThan(runway(rv, "arrival", strips.arrival, m).roll);
    expect(take({ temperature: 30 }).at.density).toBeLessThan(clean.at.density);
    expect(
      assess(rv, "departure", { ...strips.departure, length: NaN }).result,
    ).toBeNull();
  });
});
describe("linked mission and loading", () => {
  it("uses the wind at each sampled altitude when optimizing range", () => {
    const { a, engine, stock } = sky;
    const s = {
      ...sky.s,
      objective: "range" as const,
      windMs: -60 * U.knot,
      atmosphere: {
        ...sky.s.atmosphere,
        layers: [
          { altitudeM: sky.s.altitudeM, temperatureC: 10, windMs: 40 * U.knot },
        ],
      },
    };
    const r = analyze(a, stock, engine, s).result!;
    const surface = cruiseAtAltitude(a, engine, r.model, r.load.massKg, s, 0)!;
    const expected = analyze(a, stock, engine, { ...s, altitudeM: 0 }).result!
      .point!;
    expect(surface.speedMs).toBeCloseTo(expected.speedMs, 7);
    expect(surface.specificRange * surface.fuelM3s).toBeCloseTo(
      surface.speedMs + s.windMs,
      7,
    );
  });
  it("shows an overpowered descent for inspection but excludes it from recommendations", () => {
    const { a, stock, engine } = sky;
    const s = {
      ...sky.s,
      autoDescentSpeed: false,
      descentSpeedMs: 148 * U.knot,
      descentRateMs: (100 * U.ft) / 60,
      missionDistanceM: 450 * U.nm,
    };
    expect(planTrip(a, stock, engine, s).summary?.excessPower).toBe(true);
    expect(missionRange(a, stock, engine, s).error).toMatch(/available power/);
    const cells = optimizeRow(
      {
        ...sky,
        s,
        goal: "tripTime",
        deadlineMin: 360,
        levels: [s.altitudeM],
        powers: [0.65],
        vary: {
          altitude: false,
          power: false,
          mixture: false,
          propeller: false,
        },
      },
      s.altitudeM,
    );
    expect(cells[0].issue).toMatch(/available power/);
    expect(optimum(cells, "tripTime")).toBeNull();
    const job = { ...sky, s, strips: null, limits: {} };
    const row = payloadRow(job, payloadCases(job)[0]);
    expect(row.minimum).toBeNull();
    expect(row.max).toBeNull();
  });
  it("locks the pilot, varies baggage and retains the current case", () => {
    const cases = payloadCases({
      ...rv,
      strips: null,
      limits: { pilot: 600, baggage: 100 * U.lb },
    });
    expect(cases[0].current).toBe(true);
    expect(
      cases.every((c) => c.stationMasses.pilot === rv.s.stationMasses.pilot),
    ).toBe(true);
    expect(cases.some((c) => c.stationMasses.baggage === 0)).toBe(true);
    expect(cases.at(-1)!.stationMasses.baggage / U.lb).toBeCloseTo(100);
    expect(
      fuelPathOK({ ...rv, s: { ...rv.s, emptyCGM: rv.s.emptyCGM + 1 } }, 0),
    ).toBe(false);
  });
  it("round trips the preview and enforces runway constraints", () => {
    const job = { ...rv, strips: null, limits: {} };
    const c = payloadCases(job)[0];
    const row = payloadRow(job, c);
    for (const pt of [row.minimum!, row.max!]) {
      expect(pt).toBeTruthy();
      const s = tripDefaults(rv.a, rv.stock, rv.engine, {
        ...rv.s,
        missionDistanceM: pt.distance,
        fuelM3: pt.fuel,
        stationMasses: pt.stationMasses,
      });
      const mission = planTrip(rv.a, rv.stock, rv.engine, s);
      expect(mission.summary?.reserveMet).toBe(true);
      expect(mission.summary?.remainingM3).toBeCloseTo(pt.remaining, 8);
    }
    expect(row.max!.distance).toBeGreaterThan(rv.s.missionDistanceM);
    const blocked = payloadRow(
      {
        ...job,
        strips: { ...strips, departure: { ...strips.departure, length: 1 } },
      },
      c,
    );
    expect(blocked.minimum).toBeNull();
    expect(blocked.max).toBeNull();
  });
  it.each(["rv-7", "pa44-180", "c172s", "pa46-500tp"])(
    "verifies the inverse range against forward mission for %s",
    (id) => {
      const { a, stock, engine, s } = setup(id);
      const best = missionRange(a, stock, engine, s);
      expect(best.summary?.reserveMet, best.error ?? "").toBe(true);
      const t = planTrip(a, stock, engine, {
        ...s,
        missionDistanceM: best.summary!.distanceM + U.nm,
      });
      expect(t.summary?.reserveMet).not.toBe(true);
    },
  );
  it("matches a cold cruise solve after fuel burn", () => {
    const { a, engine, s } = rv;
    const r = analyze(a, engine, engine, s).result!;
    const cruise = solveCruise(
      a,
      engine,
      r.model,
      r.load.massKg - 1,
      r.at,
      s,
      r.point!.speedMs,
    );
    expect(cruise?.speedMs).toBeCloseTo(
      solveCruise(a, engine, r.model, r.load.massKg - 1, r.at, s)?.speedMs!,
      7,
    );
  });
});
describe("maneuver and gust diagrams", () => {
  const { a, engine, s } = rv,
    r = analyze(a, engine, engine, s).result!;
  it("uses n-squared induced drag and bounds sustained rate", () => {
    const rows = polarData(a, engine, s, r).rows;
    for (const p of rows) {
      const sample = maneuverPoint(p, 3.8, r.model.clMax);
      expect(sample.sustained).toBeLessThanOrEqual(sample.instant);
      if (sample.steady && sample.sustained < sample.instant)
        expect(
          requiredPower(
            p.speed,
            r.load.massKg,
            a,
            r.model,
            r.at,
            1,
            sample.sustained,
          ),
        ).toBeCloseTo(p.thrust! * p.speed, 5);
    }
    expect(turnGeometry(50, Math.SQRT2)!.radius).toBeCloseTo(2500 / U.g);
  });
  it("matches the stall intersection, symmetric gust increments and negative VD endpoint", () => {
    const l = { ...limitDefaults(a, s), vc: 85, vd: 110 };
    const g = loadDiagram(a, r, l, s);
    expect(g.rows.find((d) => d.speed === g.corner)?.positive).toBeCloseTo(
      l.positive,
    );
    expect(g.rows.at(-1)!.negative).toBeCloseTo(0);
    expect(g.rows.every((p) => Math.abs(p.up + p.down - 2) < 1e-8)).toBe(true);
    expect(g.rows.every((p) => p.flap === null)).toBe(true);
    expect(g.kg).toBeGreaterThan(0);
    expect(g.kg).toBeLessThan(0.88);
  });
  it("traces zero specific excess power only across supported cells", () => {
    const grid = energyGrid(rv, r)!;
    expect(grid.rows.every((row) => row[0] === null)).toBe(true);
    expect(contours(grid, 0).length).toBeGreaterThan(0);
  });
});
describe("twin catalog and failure performance", () => {
  const job = setup("pa44-180");
  const { a, engine, s } = job,
    r = analyze(a, engine, engine, s).result!;
  const input: Failure = {
    state: "Feathered",
    windmill: 0.2,
    rudderCd: 0.003,
    power: 1,
    thrustArm: 2,
    controlSpeed: 0,
    rudderMoment: NaN,
  };
  it("maps every ranked twin to a selectable and transferable two-engine record", () => {
    expect(twins.ranking).toHaveLength(50);
    for (const { id } of twins.ranking) {
      expect(setup(id).a.engineCount).toBe(2);
      expect(envelopeAircraft.find((x) => x.gaId === id)).toBeTruthy();
    }
  });
  it("integrates drift-down at changing weight and stops at the fuel reserve", () => {
    const failed = { ...input, state: "Windmilling" as const, power: 0.55 };
    const task = { ...job, s: { ...s, altitudeM: 15000 * U.ft } };
    const path = driftDown(task, r, failed);
    expect(path.points.length).toBeGreaterThan(2);
    const last = path.points.at(-1)!;
    expect(last.height).toBeLessThan(task.s.altitudeM);
    expect(last.height).toBeGreaterThanOrEqual(-1e-6);
    expect(last.distance).toBeGreaterThan(0);
    expect(last.burn).toBeGreaterThan(0);
    expect(last.burn).toBeLessThan(s.fuelM3);
    expect(
      driftDown({ ...task, s: { ...task.s, fuelM3: 0.001 } }, r, failed).stop,
    ).toMatch(/reserve/);
  });
  it("accounts for drag state and residual power independently", () => {
    const p = (patch: Partial<Failure>) =>
      twinPoint(job, r.model, r.load.massKg, 0, { ...input, ...patch })!;
    expect(p({}).oei).toBeLessThan(p({}).both);
    expect(p({ state: "Windmilling" }).oei).toBeLessThan(p({}).oei);
    expect(p({ power: 0.75 }).oei).toBeLessThan(p({}).oei);
    expect(failedArea(job, { ...input, state: "Stopped" })).toBeCloseTo(
      failedArea(job, input) * 8,
    );
    expect(p({ thrustArm: 0 }).moment).toBe(0);
    expect(twinPoint(rv, r.model, 500, 0, input)).toBeNull();
    expect(
      crossing(
        [
          { ...p({}), height: 0, oei: 3 },
          { ...p({}), height: 1000, oei: -1 },
        ],
        0,
      ),
    ).toBe(750);
  });
});

describe("configuration drag and inverse equilibrium", () => {
  it.each(["rv-7", "c172s", "pa44-180", "pa46-500tp"])(
    "recovers the known drag increase for %s",
    (id) => {
      const job = setup(id);
      const { a, stock, engine, s } = job;
      const r = analyze(a, stock, engine, s).result!;
      const changed = dragChange(job, r, 0.002)!;
      expect(changed.point.speedMs).toBeLessThan(r.point!.speedMs);
      expect(targetDrag(job, r, changed.point.speedMs)?.delta).toBeCloseTo(
        0.002,
        6,
      );
      expect(targetDrag(job, r, 0)).toBeNull();
      expect(dragChange(job, r, -1)).toBeNull();
    },
  );
  it("keeps the gear contribution separate from the clean override", () => {
    const job = setup("m20e");
    const { a, stock, engine, s } = job;
    s.gearDown = true;
    const r = analyze(a, stock, engine, s).result!;
    const p = dragChange(job, r, 0)!;
    expect(p.cd0Override + s.gearDragDelta).toBeCloseTo(r.model.cd0);
    expect(p.point.speedMs).toBeCloseTo(r.point!.speedMs);
    expect(
      targetDrag(
        { ...job, s: { ...s, objective: "range" } },
        r,
        p.point.speedMs,
      ),
    ).toBeNull();
  });
});

describe("range comparisons and route boundary", () => {
  const job = { ...rv, strips: null, limits: { baggage: 100 * U.lb } };
  it("preserves the base trip and offsets every weather level", () => {
    const data = {
      ...job,
      s: {
        ...job.s,
        atmosphere: {
          ...job.s.atmosphere,
          layers: [{ altitudeM: 1500, temperatureC: 3, windMs: 8 }],
        },
      },
    };
    const copy = structuredClone(data);
    const wind = overlayJob({ ...data, overlay: { key: "wind", value: -3 } })!;
    expect(wind.s.atmosphere.layers![0].windMs).toBe(5);
    expect(wind.s.windMs).toBe(job.s.windMs - 3);
    expect(
      overlayJob({ ...data, overlay: { key: "power", value: 0.65 } })?.s
        .powerFraction,
    ).toBe(0.65);
    expect(
      overlayJob({ ...data, overlay: { key: "altitude", value: 3000 } })?.s
        .altitudeM,
    ).toBe(3000);
    expect(() =>
      overlayJob({ ...data, overlay: { key: "power", value: 1.4 } }),
    ).toThrow();
    expect(data).toEqual(copy);
  });
  it("reduces achievable distance for extra reserve and respects a zero baggage cap", () => {
    const base = payloadCases({ ...job, limits: { baggage: 0 } });
    expect(base.some((c) => c.stationMasses.baggage === 0)).toBe(true);
    const other = overlayJob({
      ...job,
      overlay: { key: "reserve", value: job.s.reserveSeconds + 900 },
    })!;
    expect(payloadRow(other, base[0]).max!.distance).toBeLessThan(
      payloadRow(job, base[0]).max!.distance,
    );
  });
  it(
    "refines the upper payload transition and rechecks it at the exact route distance",
    { timeout: 30000 },
    () => {
      const cases = payloadCases(job);
      const high = cases.at(-1)!,
        low = cases[1];
      const distance =
        (payloadRow(job, high).max!.distance +
          payloadRow(job, low).max!.distance) /
        2;
      const route = { ...job, s: { ...job.s, missionDistanceM: distance } };
      const endpoints = [payloadRow(route, high), payloadRow(route, low)];
      const refined = refinePayload(route, endpoints)!;
      expect(refined.payload).toBeGreaterThan(endpoints[1].payload);
      expect(refined.payload).toBeLessThan(endpoints[0].payload);
      expect(refined.minimum?.distance).toBeCloseTo(distance);
      expect(refined.minimum!.remaining).toBeGreaterThanOrEqual(
        refined.minimum!.reserve - 1e-8,
      );
    },
  );
});
