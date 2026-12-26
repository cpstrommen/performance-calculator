import { describe, expect, it } from "vitest";
import { aircraft, defaultScenario, engines } from "../data";
import { atmosphereAt } from "../core/atmosphere";
import { mission } from "../core/mission";
import { U } from "../core/units";
import { envelopeSources, searchAircraft } from "./aircraft";
import { airDataAt, standardAtmosphere } from "./airdata";
import { scenarioPoint, temperatureOffset, tripTrace } from "./scenario";
import {
  arrivalSchedule,
  axisMach,
  axisSpeed,
  cruisePoints,
  envelopeAircraft,
  envelopeBounds,
  envelopeOutline,
  flightProfiles,
  insideEnvelope,
  settingsForAircraft,
  vmoAt,
} from "./envelope";
import {
  crystalTwc,
  defaultIcingSettings,
  icingConditions,
  probeCondition,
  withinIcing,
} from "./icing";

describe("independent aircraft envelope catalog", () => {
  it("includes every requested family and variant selectors have unique identifiers", () => {
    const models = envelopeAircraft.map((a) => a.model);
    for (const required of [
      "Concorde",
      "ERJ 135",
      "ERJ 140",
      "ERJ 145",
      "E170",
      "E175",
      "E190",
      "E195",
      "E190-E2",
      "E195-E2",
      "CRJ200",
      "CRJ550",
      "CRJ700",
      "CRJ900",
      "CRJ1000",
      "737-600",
      "737-700",
      "737-800",
      "737-900",
      "A318",
      "A319",
      "A320",
      "A321",
      "Citation CJ1",
      "Citation CJ2",
      "Citation CJ3",
      "Citation CJ4",
      "G600",
      "G700",
      "G800",
      "M20K 305 Rocket",
    ])
      expect(models).toContain(required);
    expect(new Set(envelopeAircraft.map((a) => a.id)).size).toBe(
      envelopeAircraft.length,
    );
    expect(envelopeAircraft.find((a) => a.model === "G700")!.mmo).toBe(0.935);
    expect(envelopeAircraft.find((a) => a.model === "G800")!.mmo).toBe(0.935);
    expect(
      envelopeAircraft.find((a) => a.model === "M20K 305 Rocket")!.ceilingFt,
    ).toBe(24000);
  });
  it("has distinct selectable make/model/variant combinations", () => {
    const labels = envelopeAircraft.map((a) =>
      [a.make, a.model, a.variant].join("/"),
    );
    expect(labels.filter((l, i) => labels.indexOf(l) !== i)).toEqual([]);
  });
  it("uses independent descent schedules and Mach crossover", () => {
    const a320 = envelopeAircraft.find((a) => a.model === "A320")!;
    const s = {
      ...settingsForAircraft(a320),
      cruiseAltitudeFt: 36000,
      speedAxis: "kcas" as const,
    };
    const medium = flightProfiles(a320, s).find(
      (p) => p.level === "Medium" && p.kind === "arrival",
    )!.points;
    expect(medium[0].mach).toBeCloseTo(0.77, 5);
    expect(axisSpeed(s, medium[50])).toBeCloseTo(144 / U.knot, 5);
    expect(axisSpeed(s, medium[80])).toBeLessThan(250);
    expect(
      arrivalSchedule(envelopeAircraft.find((a) => a.model === "737-800")!),
    ).toEqual({ cas: 280, mach: 0.78 });
    expect(
      arrivalSchedule(envelopeAircraft.find((a) => a.model === "ERJ 145")!)
        .mach,
    ).toBe(0.74);
    expect(
      arrivalSchedule(envelopeAircraft.find((a) => a.gaId === "pa28-181")!).cas,
    ).toBe(122);
  });
  it("applies Concorde's speed schedule, Mach cap and hot-day temperature limit", () => {
    const a = envelopeAircraft.find((a) => a.model === "Concorde")!;
    const s = settingsForAircraft(a);
    expect(
      [0, 2500, 5000, 32000, 37500, 43000, 60000].map((h) => vmoAt(a, h)),
    ).toEqual([300, 350, 400, 400, 465, 530, 530]);
    expect(envelopeBounds(a, s, 55000).high).toBe(2.04);
    const warm = { ...s, isaOffsetC: 15 };
    const cap = envelopeBounds(a, warm, 55000).high;
    expect(cap).toBeLessThan(2);
    expect(airDataAt(cap, 55000, -56.5 + 15).tat).toBeCloseTo(127, 6);
    expect(insideEnvelope(a, s, { mach: 2, pressureAltitude: 60001 })).toBe(
      false,
    );
  });
  it("projects each speed axis at local pressure and temperature and reverses chart clicks", () => {
    const s = settingsForAircraft(
      envelopeAircraft.find((a) => a.model === "Concorde")!,
    );
    for (const speedAxis of ["mach", "ktas", "kcas"] as const) {
      for (const [mach, altitudeFt] of [
        [0.5, 10000],
        [1, 30000],
        [2, 55000],
      ]) {
        const settings = { ...s, speedAxis, isaOffsetC: 9 };
        const point = airDataAt(
          mach,
          altitudeFt,
          airDataAt(mach, altitudeFt).sat + 9,
        );
        const x = axisSpeed(settings, { mach, altitudeFt });
        expect(x).toBeCloseTo(point[speedAxis], 7);
        expect(axisMach(settings, x, altitudeFt)).toBeCloseTo(mach, 8);
      }
    }
  });
  it(
    "keeps all six speed schedules and five cruise points within each selected reference envelope",
    { timeout: 30000 },
    () => {
      for (const a of envelopeAircraft) {
        const settings = settingsForAircraft(a),
          outline = envelopeOutline(a, settings),
          profiles = flightProfiles(a, settings),
          points = cruisePoints(a, settings);
        expect(outline.polygon.length).toBeGreaterThan(300);
        expect(profiles).toHaveLength(6);
        expect(points).toHaveLength(5);
        for (const profile of profiles) {
          expect(profile.points.length).toBeGreaterThan(1);
          if (profile.kind === "arrival")
            expect(
              profile.points.every(
                (p, i) => !i || p.altitudeFt < profile.points[i - 1].altitudeFt,
              ),
              a.id,
            ).toBe(true);
          const outside = profile.points.find(
            (p) =>
              !insideEnvelope(a, settings, {
                mach: p.mach,
                pressureAltitude: p.altitudeFt,
              }),
          );
          expect(outside, `${a.id}: ${profile.name}`).toBeUndefined();
        }
        for (const p of points)
          expect(
            insideEnvelope(a, settings, {
              mach: p.mach,
              pressureAltitude: p.altitudeFt,
            }),
          ).toBe(true);
      }
    },
  );
  it("honors low-altitude speed branches and retains points beyond a reference limit for inspection", () => {
    const erj = envelopeAircraft.find(
      (a) => a.model === "ERJ 145" && a.variant === "LR",
    )!;
    expect(vmoAt(erj, 8000)).toBe(250);
    expect(vmoAt(erj, 9000)).toBe(285);
    expect(vmoAt(erj, 10000)).toBe(320);
    expect(
      insideEnvelope(erj, settingsForAircraft(erj), airDataAt(0.9, 35000)),
    ).toBe(false);
  });
  it("truncates generated profiles where a changed reference lift boundary meets the speed limit", () => {
    const a = envelopeAircraft.find((row) => row.model === "G700")!;
    const settings = {
      ...settingsForAircraft(a),
      weightFraction: 1.2,
      clMaxClean: 0.5,
      clMaxLanding: 1,
    };
    for (const profile of flightProfiles(a, settings))
      for (const point of profile.points)
        expect(
          insideEnvelope(a, settings, {
            mach: point.mach,
            pressureAltitude: point.altitudeFt,
          }),
        ).toBe(true);
    for (const point of cruisePoints(a, settings))
      expect(
        insideEnvelope(a, settings, {
          mach: point.mach,
          pressureAltitude: point.altitudeFt,
        }),
      ).toBe(true);
  });
});
describe("CFR icing windows and public probe guidance", () => {
  it("crosses the continuous D1 / P envelope twice at ISA and once at ISA +5", () => {
    const inside = (h: number, offset = 0) =>
      withinIcing("d-crystal", h, airDataAt(0.7, h).sat + offset);
    // Bracket each crossing without treating graph readings as exact limits.
    for (const [lo, hi] of [
      [9100, 9400],
      [27600, 27900],
      [37900, 38200],
      [45600, 46000],
    ]) {
      expect(inside(lo)).not.toBe(inside(hi));
    }
    for (const h of [28000, 30000, 35000, 37000]) {
      expect(inside(h)).toBe(false);
      expect(inside(h, 5)).toBe(true);
    }
    expect(inside(40000)).toBe(true);
    expect(crystalTwc(35000, -54.34)).toBeNull();
    expect(crystalTwc(35000, -49.34)).toBeGreaterThan(0);
  });
  it("keeps the fixed takeoff case and unspecified long-exposure liquid split distinct", () => {
    const takeoff = icingConditions(airDataAt(0.2, 3000, -9), {
      ...defaultIcingSettings,
      takeoffSurfaceFt: 3000,
    }).find((row) => row.id === "c-takeoff")!;
    expect(takeoff.inside).toBe(true);
    expect(takeoff.lwc).toBe(0.35);
    expect(takeoff.extentNm).toBeNull();
    expect(withinIcing("c-takeoff", 4600, -9, 3000)).toBe(false);
    const longer = icingConditions(airDataAt(0.5, 15000, -10), {
      ...defaultIcingSettings,
      extentNm: 100,
    }).find((row) => row.id === "d-crystal")!;
    expect(longer.twc).not.toBeNull();
    expect(longer.lwc).toBeNull();
    expect(longer.iwc).toBeNull();
  });
  it("uses the altitude/temperature polygons rather than a single universal icing band", () => {
    expect(withinIcing("c-continuous", 0, -30)).toBe(true);
    expect(withinIcing("c-continuous", 22000, -20)).toBe(true);
    expect(withinIcing("c-continuous", 23000, -20)).toBe(false);
    expect(withinIcing("o-drizzle", 22000, -25)).toBe(true);
    expect(withinIcing("o-drizzle", 22000, -26)).toBe(false);
    expect(withinIcing("o-rain", 0, -13)).toBe(true);
    expect(withinIcing("o-rain", 12000, -1)).toBe(false);
    expect(withinIcing("c-extension", 28000, -38)).toBe(true);
    expect(withinIcing("c-intermittent", 28000, -38)).toBe(false);
    expect(withinIcing("d-crystal", 40000, -60)).toBe(true);
    expect(withinIcing("d-crystal", 30000, -50)).toBe(false);
  });
  it("interpolates Appendix C by droplet size and does not extrapolate beyond its diameter/extent data", () => {
    const point = airDataAt(0.4, 10000, -20);
    const rows = icingConditions(point, defaultIcingSettings);
    expect(rows.find((r) => r.id === "c-continuous")!.lwc).toBeCloseTo(0.23, 4);
    expect(rows.find((r) => r.id === "c-intermittent")!.lwc).toBeCloseTo(
      1.7,
      4,
    );
    expect(
      icingConditions(point, { ...defaultIcingSettings, medUm: 45 }).find(
        (r) => r.id === "c-continuous",
      )!.lwc,
    ).toBeNull();
    expect(
      icingConditions(point, {
        ...defaultIcingSettings,
        intermittentExtentNm: 20,
      }).find((r) => r.id === "c-intermittent")!.lwc,
    ).toBeNull();
  });
  it("applies the distinct Appendix O MVD groups and logarithmic cloud-length factor", () => {
    const point = airDataAt(0.3, 0, -10),
      factor = 1.266 - 0.213 * Math.log10(17.4);
    const rows = icingConditions(point, defaultIcingSettings),
      large = icingConditions(point, {
        ...defaultIcingSettings,
        sldMvd: "large",
      });
    expect(rows.find((r) => r.id === "o-drizzle")!.lwc).toBeCloseTo(
      (0.29 + ((0.44 - 0.29) * 15) / 25) * factor,
      6,
    );
    expect(large.find((r) => r.id === "o-drizzle")!.lwc).toBeLessThan(
      rows.find((r) => r.id === "o-drizzle")!.lwc!,
    );
  });
  it("applies crystal water content only inside D1 and separates peak/local probe water from the regulatory mean", () => {
    expect(crystalTwc(20000, -40)).toBeCloseTo(2.1, 5);
    expect(crystalTwc(30000, -50)).toBeNull();
    const point = airDataAt(0.7, 20000, -40),
      rows = icingConditions(point, defaultIcingSettings),
      row = rows.find((r) => r.id === "d-crystal")!;
    expect(row.twc).toBeCloseTo(2.1, 5);
    expect(row.lwc).toBe(0);
    expect(row.iwc).toBeCloseTo(2.1, 5);
    const probe = probeCondition(point, {
      ...defaultIcingSettings,
      concentration: 2,
    });
    expect(probe.peakTwc).toBeCloseTo(2.1 / 0.65, 5);
    expect(probe.localTwc).toBeCloseTo((2 * 2.1) / 0.65, 5);
    const custom = probeCondition(point, {
      ...defaultIcingSettings,
      probeOverride: true,
      probeLwc: 0.5,
      probeIwc: 4,
      concentration: 1.2,
    });
    expect(custom.localTwc).toBeCloseTo(5.4, 6);
  });
});

it("projects every scenario aircraft once and keeps all selector paths and source references valid", () => {
  const linked = envelopeAircraft.filter((a) => a.gaId);
  expect(linked.map((a) => a.gaId).sort()).toEqual(
    aircraft.map((a) => a.id).sort(),
  );
  expect(
    new Set(envelopeAircraft.map((a) => [a.make, a.model, a.variant].join("|")))
      .size,
  ).toBe(envelopeAircraft.length);
  for (const a of envelopeAircraft) {
    expect(
      a.sources.every((id) => Boolean(envelopeSources[id]?.url)),
      a.id,
    ).toBe(true);
  }
  for (const q of [
    "TBM 960",
    "PC12 NGX",
    "Challenger 650",
    "Citation XLS+",
    "CRJ900",
    "Q400",
    "A350-1000",
    "777-300ER",
    "421C",
    "Bonanza A36",
    "Mooney Rocket",
    "Baron G58",
  ]) {
    expect(searchAircraft(q).length, q).toBeGreaterThan(0);
  }
});
it("uses TAS for RV speed boundaries and EAS for the 787", () => {
  const rv = envelopeAircraft.find((a) => a.gaId === "rv-7")!;
  const settings = settingsForAircraft(rv);
  const h = 10000;
  const upper = envelopeBounds(rv, settings, h).high;
  expect(airDataAt(upper, h).ktas).toBeCloseTo(rv.vmoKcas, 5);
  const boeing = envelopeAircraft.find((a) => a.model === "787-9")!;
  const p = airDataAt(
    envelopeBounds(boeing, settingsForAircraft(boeing), h).high,
    h,
  );
  expect(p.ktas * Math.sqrt(p.density / 1.225)).toBeCloseTo(350, 5);
});

it("uses scenario pressure, temperature and moist-air sound speed throughout the trip", () => {
  const a = aircraft.find((a) => a.id === "rv-7")!;
  const engine = engines.find((e) => e.id === a.engineId)!;
  const s = defaultScenario(a);
  s.atmosphere = {
    ...s.atmosphere,
    qnhPa: 97500,
    surfaceTempC: 22,
    dewPointC: 14,
    lapseKPerM: 0.005,
  };
  s.autoDescentSpeed = false;
  s.destinationElevationM = 1200 * U.ft;
  const trip = mission(a, engine, engine, s);
  expect(trip.error).toBeNull();
  const trace = tripTrace(s, trip.points);
  const at = atmosphereAt(s.atmosphere, s.altitudeM);
  const index = trip.points.findIndex((p) => p.phase === "Cruise");
  const point = scenarioPoint(at, trip.points[index].tasMs, 0.9);
  expect(point.pressureAltitude).not.toBeCloseTo(s.altitudeM / U.ft, 0);
  expect(point.pressureAltitude).toBeCloseTo(trace[index].altitudeFt, 6);
  expect(point.mach).toBeCloseTo(trace[index].mach, 8);
  expect(
    standardAtmosphere(point.pressureAltitude * U.ft).temperatureK +
      temperatureOffset(point),
  ).toBeCloseTo(at.temperatureK, 6);
  for (const [i, p] of trip.points.entries()) {
    const air = atmosphereAt(s.atmosphere, p.altitudeM);
    expect(
      standardAtmosphere(trace[i].altitudeFt * U.ft).pressurePa,
    ).toBeCloseTo(air.pressurePa, 5);
    expect(trace[i].mach * air.soundSpeed).toBeCloseTo(p.tasMs, 7);
    if (p.phase === "Climb")
      expect(p.tasMs * Math.sqrt(air.densityRatio)).toBeCloseTo(
        s.climbSpeedEASMs,
        6,
      );
    if (p.phase === "Descent" || p.phase === "Arrival")
      expect(p.tasMs).toBeCloseTo(s.descentSpeedMs, 6);
  }
});
