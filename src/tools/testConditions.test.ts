import { expect, it } from "vitest";
import { airDataAt } from "./airdata";
import { inPolygon, withinIcing } from "./icing";
import {
  engineBands,
  enginePolygons,
  inEngineBand,
  inProbeRegion,
  probeTestTwc,
  testConditions,
  totalTemperature,
} from "./testConditions";
import { U } from "../core/units";

it("projects the §33.68 TAT bands through the selected temperature profile", () => {
  for (const offset of [-10, 0, 15]) {
    for (const band of Object.values(engineBands)) {
      const polys = enginePolygons(band, offset, 0.95, 55000).map((poly) =>
        poly.map((p) => [p.mach, p.altitudeFt]),
      );
      for (let h = 1200; h < 55000; h += 1650) {
        for (const m of [0.05, 0.25, 0.4, 0.62, 0.81, 0.93]) {
          const point = airDataAt(m, h);
          const t = totalTemperature(point.sat + offset, m);
          expect(polys.some((poly) => inPolygon(poly, m, h))).toBe(
            inEngineBand(band, t),
          );
        }
      }
    }
  }
});
it("uses ideal TAT regardless of sensor recovery and covers the separate holding cycles", () => {
  const applicable = (tat: number) => {
    const point = airDataAt(0.5, 16000, (tat + 273.15) / 1.05 - 273.15, 0.7);
    return testConditions(point, ["engine-ice"])
      .filter((r) => r.inside)
      .map((r) => r.water);
  };
  expect(applicable(-4)).toEqual([2]);
  expect(applicable(-6)).toEqual([2]);
  expect(applicable(-7)).toEqual([]);
  expect(applicable(-10)).toEqual([1.7, 0.3]);
  expect(applicable(-14)).toEqual([1.7, 0.3, 0.25]);
  expect(applicable(-20)).toEqual([1, 0.25]);
});
it("distinguishes AMC probe regions from Appendix P and respects curve limits", () => {
  expect(withinIcing("d-crystal", 35000, -54)).toBe(false);
  expect(inProbeRegion("glaciated", 35000, -54)).toBe(true);
  expect(probeTestTwc("glaciated", 35000, -54)).toBeGreaterThan(0);
  expect(probeTestTwc("glaciated", 46000, -60)).toBeCloseTo(5.2);
  expect(probeTestTwc("glaciated", 46000, -68)).toBeNull();
  expect(inProbeRegion("glaciated", 46000, -71)).toBe(false);
  expect(inProbeRegion("glaciated", 46000, -25)).toBe(false);
  expect(inProbeRegion("mixed", 25000, -41)).toBe(false);
  expect(probeTestTwc("mixed", 23000, -40)).toBeCloseTo(4.1 * 0.65 * 1.175);
});
it("computes each airspeed heavy rain case separately", () => {
  const p = airDataAt(0.35, 10000);
  const rows = testConditions(p, ["heavy-rain"]);
  expect(rows.map((r) => r.water)).toEqual([1, 6, 15]);
  expect(rows.map((r) => r.extentNm)).toEqual([50, 3, 0.5]);
  expect(rows[0].seconds).toBeCloseTo((50 * U.nm) / (p.ktas * U.knot));
  expect(
    testConditions(airDataAt(0.35, 10001), ["heavy-rain"]).every(
      (r) => r.water === null,
    ),
  ).toBe(true);
});
it("interpolates Appendix B without extending either table past 46,000 ft", () => {
  const rows = (h: number) =>
    testConditions(airDataAt(0.4, h), ["b-rain", "b-hail"]);
  expect(rows(0).map((r) => r.water)).toEqual([20, 6]);
  expect(rows(23150)[0].water).toBeCloseTo(17.6);
  expect(rows(15500)[1].water).toBeCloseTo(9.45);
  expect(rows(46000)[0].water).toBeCloseTo(5.2, 10);
  expect(rows(46000)[1].water).toBeCloseTo(0.2, 10);
  expect(rows(15000).map((r) => r.seconds)).toEqual([180, 30]);
  expect(rows(46001).every((r) => r.water === null && r.flux === null)).toBe(
    true,
  );
});
