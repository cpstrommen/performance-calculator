import { descentReference } from "../core/descent";
import catalog from "../../data/explorer/aircraft.json";
import families from "../../data/explorer/families.json";
import { aircraft, engines, sources } from "../data";
import { U } from "../core/units";
import type { Aircraft } from "../core/types";

export type EnvelopeAircraft = Omit<
  (typeof catalog.aircraft)[number],
  "landingStallKcas" | "cleanStallKcas"
> & {
  basis?: "TAS" | "EAS" | "CAS";
  cruiseMach?: number;
  descentCas?: number;
  gaId?: string;
  referenceOnly?: boolean;
  code?: string;
};
export const envelopeSources: Record<
  string,
  { title: string; url: string; note: string }
> = { ...catalog.sources };
const identifier = (...parts: string[]) =>
  parts
    .map((part) =>
      part
        .toLowerCase()
        .replaceAll("+", " plus")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/-$/, ""),
    )
    .join("-");
const additional = Object.entries(families.additionalVariants).flatMap(
  ([model, variants]) =>
    variants.map((variant) => {
      const base = catalog.aircraft.find(
        (a) =>
          a.model === model &&
          (!variant.match(/^-\d{3}N/) || a.variant.includes("N ·")),
      )!;
      return {
        ...base,
        id: identifier(base.make, model, variant),
        variant,
        referenceOnly: true,
        note:
          "This variant uses the " +
          model +
          " family reference profile. " +
          base.note,
      };
    }),
);

const expanded: EnvelopeAircraft[] = families.groups.flatMap((g) => {
  const slow =
    g.category === "Piston" || g.category === "Turboprop" || g.cruiseMach < 0.6;
  const transport = ["Regional", "Widebody", "Narrowbody"].includes(g.category);
  const piston = g.category === "Piston";
  return g.variants.map((variant) => ({
    id: identifier(g.make, g.model, variant),
    make: g.make,
    model: g.model,
    variant,
    code: g.code,
    family: g.category,
    mtowKg: g.massLb * U.lb,
    wingAreaM2: g.wingAreaM2,
    basis: g.model.startsWith("787-") ? ("EAS" as const) : ("CAS" as const),
    vmoKcas: g.speedKt,
    mmo: g.mmo,
    ceilingFt: g.ceilingFt,
    lowVmoKcas: null,
    lowVmoTopFt: 0,
    climbCas: Math.round(g.speedKt * (piston ? 0.55 : slow ? 0.68 : 0.83)),
    climbMach: g.cruiseMach * (slow ? 0.93 : 0.98),
    cruiseMach: g.cruiseMach,
    clMaxClean: slow || transport ? 1.5 : 1.4,
    clMaxLanding: piston ? 2 : slow ? 2.2 : transport ? 2.8 : 2.4,
    sources: g.sources,
    scheduleSource: null,
    referenceOnly: true,
    note:
      "Family reference profile · " +
      g.code +
      ". " +
      (g.sources.includes("BCA")
        ? "See the linked BCA model data for weight and speed references. "
        : g.sources.includes("FAA_ACD")
          ? "Takeoff mass uses the FAA type reference. "
          : "Mass is a group reference. ") +
      "Variants in this group share geometry, speeds and ceiling. Values without a specific source below are modeling inputs.",
  }));
});

// Project the original GA records in one direction. Never append to the scenario catalog.
function projectGA(a: Aircraft): EnvelopeAircraft {
  const engine = engines.find((e) => e.id === a.engineId)!;
  const turbine = engine.kind === "turboprop",
    jet = engine.kind === "jet";
  const turbo = engine.kind === "turbo",
    fast =
      a.retractableGear || a.family === "Lancair" || a.family === "Glasair";
  const wingLoading = (a.maxMassKg * U.g) / a.wingAreaM2;
  const cl = (speed: number) => (2 * wingLoading) / (1.225 * speed ** 2);
  const clean =
    a.cleanStallEASMs ?? a.cleanStallCASMs ?? a.nominalSpeeds?.vs1?.speedMs;
  const landing = a.nominalSpeeds?.vs0?.speedMs;
  const clMaxClean = clean ? cl(clean) : 1.5;
  const clMaxLanding = landing
    ? Math.max(cl(landing), clMaxClean)
    : Math.max(2, clMaxClean);
  const stall = Math.sqrt((2 * wingLoading) / (1.225 * clMaxClean)) / U.knot;
  const power = engine.ratedPowerW * (a.engineCount ?? 1);
  // Balance propulsive power against parasite drag for a sea-level speed scale.
  const dragSpeed =
    Math.cbrt(
      (2 * 0.78 * power) /
        (1.225 * a.wingAreaM2 * (a.cd0Default ?? (fast ? 0.025 : 0.034))),
    ) / U.knot;
  const cruise = a.reference?.tasMs
    ? a.reference.tasMs / U.knot
    : jet
      ? 230
      : dragSpeed * 0.91;
  const vmo = a.vne
    ? a.vne.speedMs / U.knot
    : Math.round(Math.max(2 * stall, 1.22 * cruise));
  const ceilingFt = turbine
    ? 30000
    : jet
      ? 18000
      : turbo
        ? 25000
        : fast
          ? 20000
          : stall < 45
            ? 12000
            : 15000;
  const [name, variant] = a.name.split(" · ");
  const model = name.startsWith(a.family + " ")
    ? name.slice(a.family.length + 1)
    : name;
  for (const id of a.sources) {
    const source = sources[id];
    if (source)
      envelopeSources[id] = {
        title: source.title,
        url: source.url,
        note: "Performance catalog reference for " + a.family + ".",
      };
  }
  return {
    id: "ga-" + a.id,
    gaId: a.id,
    make: a.family,
    model,
    variant: variant ?? "Standard",
    family: turbine ? "Turboprop" : jet ? "Light jet" : "Piston",
    mtowKg: a.maxMassKg,
    wingAreaM2: a.wingAreaM2,
    basis: a.vne?.basis ?? "CAS",
    vmoKcas: vmo,
    mmo: null,
    ceilingFt,
    lowVmoKcas: null,
    lowVmoTopFt: 0,
    clMaxClean,
    clMaxLanding,
    climbCas: Math.round(Math.max(1.35 * stall, 0.62 * cruise)),
    descentCas: descentReference(a.id) ?? Math.max(1.4 * stall, 0.88 * cruise),
    climbMach: cruise / 610,
    cruiseMach: cruise / 620,
    scheduleSource: null,
    sources: a.sources.filter((id) => !!sources[id]),
    referenceOnly: true,
    note:
      "Performance catalog mass and wing area. " +
      (a.vne
        ? "Speed boundary uses the catalog VNE in " + a.vne.basis + "."
        : "Speed boundary uses reference cruise speed or a power and drag model with a stall-speed floor.") +
      " The altitude cap is a class reference. " +
      (clean
        ? "Clean lift uses the catalog stall speed."
        : "Lift coefficients use class defaults."),
  };
}
export const envelopeAircraft: EnvelopeAircraft[] = [
  ...catalog.aircraft,
  ...additional,
  ...expanded,
  ...aircraft.map(projectGA),
];

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9+]/g, "");
const searchable = envelopeAircraft.map((a) => ({
  a,
  key: [
    a.make,
    a.model,
    a.variant,
    a.code,
    a.model.split(" ")[0] + a.variant,
    a.make + a.variant,
    a.model + a.variant,
    a.make + a.model,
    a.model.startsWith("A32") || a.model === "A319"
      ? /^-\d{3}N/.test(a.variant)
        ? a.model + "neo"
        : ""
      : "",
    a.model.startsWith("Dash 8") ? "DHC8" + a.model.slice(-3) : "",
    a.model.startsWith("Citation") ? "Citation" + a.variant : "",
    a.model.replace(/\s*\d+$/, "") + a.variant,
  ]
    .map((x) => normalize(x ?? ""))
    .join(" "),
}));
export function searchAircraft(query: string) {
  const terms = query.split(/\s+/).map(normalize).filter(Boolean);
  if (!terms.length) return [];
  return searchable
    .filter((row) => terms.every((t) => row.key.includes(t)))
    .map((row) => row.a);
}
