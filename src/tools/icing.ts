import icing from "../../data/explorer/icing.json";
import type { AirDataPoint } from "./airdata";
import { fluxUnit, standardAtmosphere } from "./airdata";
import { U } from "../core/units";

export const icingSources = icing.sources;
export const icingWindows = icing.windows;
export type IcingId = (typeof icingWindows)[number]["id"];
export interface IcingSettings {
  takeoffSurfaceFt: number;
  medUm: number;
  sldMvd: "small" | "large";
  extentNm: number;
  intermittentExtentNm: number;
  includeExtension: boolean;
  concentration: number;
  probeOverride: boolean;
  probeLwc: number;
  probeIwc: number;
  probeMmd: number;
  probeMinutes: number;
}
export const defaultIcingSettings: IcingSettings = {
  takeoffSurfaceFt: 0,
  medUm: 20,
  sldMvd: "small",
  extentNm: 17.4,
  intermittentExtentNm: 2.6,
  includeExtension: true,
  concentration: 1,
  probeOverride: false,
  probeLwc: 1,
  probeIwc: 3,
  probeMmd: 100,
  probeMinutes: 5,
};
export function inPolygon(
  polygon: readonly (readonly number[])[],
  x: number,
  y: number,
) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i],
      [xj, yj] = polygon[j];
    const cross = (x - xi) * (yj - yi) - (y - yi) * (xj - xi);
    if (
      Math.abs(cross) < 1e-5 &&
      x >= Math.min(xi, xj) - 1e-7 &&
      x <= Math.max(xi, xj) + 1e-7 &&
      y >= Math.min(yi, yj) - 1e-7 &&
      y <= Math.max(yi, yj) + 1e-7
    )
      return true;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}
export function withinIcing(
  id: string,
  altitudeFt: number,
  satC: number,
  takeoffSurfaceFt = 0,
) {
  if (id === "c-takeoff") {
    if (
      !Number.isFinite(takeoffSurfaceFt) ||
      altitudeFt < takeoffSurfaceFt ||
      altitudeFt > takeoffSurfaceFt + 1500
    )
      return false;
    const surfaceSat =
      satC +
      standardAtmosphere(takeoffSurfaceFt * U.ft).temperatureK -
      standardAtmosphere(altitudeFt * U.ft).temperatureK;
    return Math.abs(surfaceSat + 9) <= 0.05;
  }
  const window = icingWindows.find((w) => w.id === id);
  return Boolean(window && inPolygon(window.polygon, altitudeFt, satC));
}
export function lerp(
  points: readonly (readonly number[])[],
  x: number,
  extend = false,
) {
  if (!Number.isFinite(x) || points.length < 2) return null;
  if (!extend && (x < points[0][0] - 1e-8 || x > points.at(-1)![0] + 1e-8))
    return null;
  let i = 1;
  while (i < points.length - 1 && points[i][0] < x) i++;
  const [x0, y0] = points[i - 1],
    [x1, y1] = points[i];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}
function extentFactor(points: number[][], length: number) {
  if (!Number.isFinite(length) || length <= 0) return null;
  return lerp(
    points.map(([x, y]) => [Math.log(x), y]),
    Math.log(length),
  );
}
function cloudLwc(
  kind: "continuous" | "intermittent",
  sat: number,
  med: number,
) {
  const table = kind === "continuous" ? icing.cContinuous : icing.cIntermittent;
  const values = table.curves.map(
    (c) =>
      [
        c.temperatureC,
        lerp(
          table.medUm.map((d, i) => [d, c.lwc[i]]),
          med,
        ),
      ] as const,
  );
  if (values.some((v) => v[1] === null)) return null;
  return lerp(values as readonly (readonly number[])[], sat);
}
export function crystalTwc(altitudeFt: number, satC: number) {
  if (!withinIcing("d-crystal", altitudeFt, satC)) return null;
  const values = icing.dTwcCurves.map((c) => [
    c.temperatureC,
    Math.max(0, lerp(c.points, altitudeFt, true)!),
  ]);
  return lerp(values, satC);
}
export interface IcingCondition {
  id: string;
  name: string;
  inside: boolean;
  lwc: number | null;
  iwc: number | null;
  twc: number | null;
  extentNm: number | null;
  exposureSeconds: number | null;
  particle: string;
  waterFlux: number | null;
  note: string;
  source: string;
}
function validateCloudInputs(settings: IcingSettings) {
  const errors: string[] = [];
  if (
    !Number.isFinite(settings.takeoffSurfaceFt) ||
    settings.takeoffSurfaceFt < -1500 ||
    settings.takeoffSurfaceFt > 20000
  )
    errors.push(
      "Takeoff surface pressure altitude must be −1,500 to 20,000 ft.",
    );
  if (
    !Number.isFinite(settings.medUm) ||
    settings.medUm < 15 ||
    settings.medUm > 50
  )
    errors.push(
      "Appendix C MED must be between 15 and 50 μm (continuous maximum ends at 40 μm).",
    );
  if (
    ![settings.extentNm, settings.intermittentExtentNm].every(
      (n) => Number.isFinite(n) && n > 0,
    )
  )
    errors.push("Cloud lengths must be positive.");
  return errors;
}
export function validateIcing(settings: IcingSettings) {
  const errors = validateCloudInputs(settings);
  if (!Number.isFinite(settings.concentration) || settings.concentration <= 0)
    errors.push("The installation concentration factor must be positive.");
  if (
    !Number.isFinite(settings.probeMmd) ||
    settings.probeMmd <= 0 ||
    !Number.isFinite(settings.probeMinutes) ||
    settings.probeMinutes <= 0 ||
    (settings.probeOverride &&
      ![settings.probeLwc, settings.probeIwc].every(
        (n) => Number.isFinite(n) && n >= 0,
      ))
  )
    errors.push(
      "Enter nonnegative probe water contents, positive particle size and positive exposure time.",
    );
  return errors;
}
export function icingConditions(
  point: AirDataPoint,
  settings: IcingSettings,
): IcingCondition[] {
  // Aircraft limits and probe installation inputs do not constrain the cloud.
  if (validateCloudInputs(settings).length) return [];
  const speed = point.ktas * U.knot;
  const condition = (
    id: string,
    name: string,
    inside: boolean,
    lwc: number | null,
    iwc: number | null,
    extentNm: number | null,
    particle: string,
    note: string,
    source: string,
    total?: number | null,
  ): IcingCondition => {
    const twc =
      total !== undefined
        ? total
        : lwc === null && iwc === null
          ? null
          : (lwc ?? 0) + (iwc ?? 0);
    return {
      id,
      name,
      inside,
      lwc: inside ? lwc : null,
      iwc: inside ? iwc : null,
      twc: inside ? twc : null,
      extentNm,
      exposureSeconds:
        speed > 0 && extentNm !== null ? (extentNm * U.nm) / speed : null,
      particle,
      note,
      source,
      waterFlux:
        inside && twc !== null ? ((twc / 1000) * speed) / fluxUnit : null,
    };
  };
  const rows: IcingCondition[] = [];
  for (const kind of ["continuous", "intermittent"] as const) {
    const id = `c-${kind}`,
      extent =
        kind === "continuous"
          ? settings.extentNm
          : settings.intermittentExtentNm;
    const solid = withinIcing(id, point.pressureAltitude, point.sat);
    const extension =
      kind === "intermittent" &&
      settings.includeExtension &&
      withinIcing("c-extension", point.pressureAltitude, point.sat);
    const table =
      kind === "continuous" ? icing.cContinuous : icing.cIntermittent;
    const base = cloudLwc(kind, point.sat, settings.medUm),
      factor = extentFactor(table.extentFactors, extent);
    const lwc = base !== null && factor !== null ? base * factor : null;
    rows.push(
      condition(
        id,
        `Part 25 App C · ${kind}`,
        solid || extension,
        lwc,
        lwc === null ? null : 0,
        extent,
        `MED ${settings.medUm} μm; ${kind === "continuous" ? "15–40" : "15–50"} μm range`,
        !solid && extension
          ? "Within Figure 5 dashed possible extent."
          : base === null
            ? "The selected MED/temperature lies outside this water-content curve."
            : factor === null
              ? "Cloud length lies outside the digitized extent-factor curve."
              : "Figure water content at the selected MED and cloud length.",
        "c",
      ),
    );
  }
  for (const kind of ["drizzle", "rain"] as const) {
    const table = icing.oLwc[kind];
    const base = lerp(
      table.temperatureC.map((t, i) => [
        t,
        (settings.sldMvd === "small" ? table.smallMvd : table.largeMvd)[i],
      ]),
      point.sat,
    );
    const factor = 1.266 - 0.213 * Math.log10(settings.extentNm);
    const lwc = base === null || factor <= 0 ? null : base * factor;
    rows.push(
      condition(
        `o-${kind}`,
        `Part 25 App O · freezing ${kind}`,
        withinIcing(`o-${kind}`, point.pressureAltitude, point.sat),
        lwc,
        lwc === null ? null : 0,
        settings.extentNm,
        `MVD ${settings.sldMvd === "small" ? "<40" : ">40"} μm; maximum drops ${kind === "drizzle" ? "100–500" : ">500"} μm`,
        `Vertical cloud extent ≤${kind === "drizzle" ? "12,000" : "7,000"} ft; LWC scaled by 1.266 − 0.213 log₁₀(H).`,
        "o",
      ),
    );
  }
  // FAA Part 33 Appendix D and EASA CS-25 Appendix P share Figures 1–3
  // and Table 1. Use one result for the coincident specifications.
  const dBase = crystalTwc(point.pressureAltitude, point.sat),
    dFactor = extentFactor(icing.dExtentFactors, settings.extentNm);
  const twc = dBase !== null && dFactor !== null ? dBase * dFactor : null;
  // Table 1 permits a range of liquid fractions. Report the upper permissible
  // liquid portion at this cloud length; IWC is the corresponding remainder.
  const dLwc =
    twc === null
      ? null
      : point.sat < -20
        ? 0
        : settings.extentNm <= 50
          ? Math.min(twc, 1)
          : null;
  rows.push(
    condition(
      "d-crystal",
      "Part 33 Appendix D / CS-25 Appendix P · mixed phase / crystals",
      withinIcing("d-crystal", point.pressureAltitude, point.sat),
      dLwc,
      twc === null || dLwc === null ? null : twc - dLwc,
      settings.extentNm,
      "Ice MMD 50–200 μm (equivalent sphere)",
      dFactor === null
        ? "Cloud length outside Figures D3 and 3 (4.5–300 nm)."
        : dLwc === null && twc !== null
          ? "Table 1 specifies ≤1.0 g/m³ for ≤50 nm and ≤0.5 g/m³ for indefinite exposure; it supplies no interpolation for longer finite exposures. Liquid/ice split is unspecified here."
          : "Figures D2 and 2 give TWC. Figures D3 and 3 adjust for cloud length. LWC uses the Table 1 upper bound.",
      "d",
      twc,
    ),
  );
  rows.push(
    condition(
      "c-takeoff",
      "Part 25 App C · takeoff case",
      withinIcing(
        "c-takeoff",
        point.pressureAltitude,
        point.sat,
        settings.takeoffSurfaceFt,
      ),
      0.35,
      0,
      null,
      "MED 20 μm",
      "Fixed surface SAT −9 °C; surface to 1,500 ft AGL. Ground SAT follows the selected temperature profile.",
      "c",
    ),
  );
  return rows;
}
export function probeCondition(point: AirDataPoint, settings: IcingSettings) {
  const base = crystalTwc(point.pressureAltitude, point.sat);
  const peakTwc = base === null ? null : base / 0.65;
  const intermittent = cloudLwc("intermittent", point.sat, settings.medUm);
  const lwc = settings.probeOverride
    ? settings.probeLwc
    : peakTwc === null
      ? null
      : point.sat < -40
        ? 0
        : Math.min(peakTwc, intermittent ?? 0);
  const iwc = settings.probeOverride
    ? settings.probeIwc
    : peakTwc === null || lwc === null
      ? null
      : Math.max(0, peakTwc - lwc);
  const twc = lwc === null || iwc === null ? null : lwc + iwc;
  return {
    lwc,
    iwc,
    twc,
    peakTwc,
    localTwc: twc === null ? null : twc * settings.concentration,
    massFlux:
      twc === null
        ? null
        : (((twc * settings.concentration) / 1000) * point.ktas * U.knot) /
          fluxUnit,
    mmd: settings.probeMmd,
    durationSeconds: settings.probeMinutes * 60,
    method: settings.probeOverride
      ? "User-defined probe case"
      : "Public FAA guidance: 17.4-nm D2 TWC / 0.65, plus installation factor",
  };
}
export function probeAltitudeClass(cruiseAltitudeFt: number) {
  if (!Number.isFinite(cruiseAltitudeFt) || cruiseAltitudeFt < 0) return null;
  return (
    icing.probeAltitudeClasses
      .find(
        ([, limit]) =>
          limit === null ||
          (typeof limit === "number" && cruiseAltitudeFt <= limit),
      )?.[0]
      ?.toString() ?? null
  );
}
