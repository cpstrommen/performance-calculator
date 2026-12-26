import models from "../../data/models.json";
import type { Propeller, Aircraft, Engine, Scenario } from "./types";
import { propellers, propDefaults } from "./propeller";
import { tripDefaults } from "./mission";
import { analyze, pressureDefaults, piston } from "./performance";
// Count catalog configurations, not fleet registrations. These break ties
// and provide an engine-specific fallback for sparse application records.
const pairings = new Map<string, number>();
for (const a of models.aircraft) {
  const key = a.engineId + ":" + a.defaultPropellerId;
  pairings.set(key, (pairings.get(key) ?? 0) + 1);
}
export function rankedPropellers(e: Engine, a: Aircraft) {
  function priority(p: Propeller) {
    if (p.id === e.preferredPropellerId) return 6;
    if (p.engines.includes(e.id)) return p.aircraft.includes(a.id) ? 5 : 4;
    if (count(p)) return 3;
    if (p.id === a.defaultPropellerId) return 2;
    return p.aircraft.includes(a.id) ? 1 : 0;
  }
  const count = (p: Propeller) => pairings.get(e.id + ":" + p.id) ?? 0;
  return [...propellers].sort(
    (p, q) =>
      priority(q) - priority(p) ||
      count(q) - count(p) ||
      p.name.localeCompare(q.name),
  );
}
export const engineCategories = [
  "Opposed NA",
  "Opposed Turbo",
  "Electronic Ignition (Rotax et al)",
  "Turboprop",
  "Other",
];
// Numerical suitability for the current inputs, never a hardware compatibility test.
export function propellerSolutions(
  a: Aircraft,
  stock: Engine,
  e: Engine,
  s: Scenario,
) {
  if (e.kind === "jet") return [];
  return rankedPropellers(e, a).flatMap((propeller) => {
    const settings = propDefaults(propeller, e);
    const point = analyze(a, stock, e, { ...s, ...settings }).result?.point;
    return point ? [{ propeller, settings, point }] : [];
  });
}
export function solvablePropellers(
  a: Aircraft,
  stock: Engine,
  e: Engine,
  s: Scenario,
) {
  return propellerSolutions(a, stock, e, s).map((row) => row.propeller);
}
export function engineScenario(
  a: Aircraft,
  stock: Engine,
  e: Engine,
  current: Scenario,
): Scenario {
  const next = {
    ...current,
    engineId: e.id,
    ...pressureDefaults(e),
    ...(current.objective === "controls" && !piston(e)
      ? { objective: "fast" as const }
      : {}),
    ...(e.defaultPowerFraction !== undefined
      ? {
          powerFraction: e.defaultPowerFraction,
          objective: "selected" as const,
        }
      : {}),
    manualPowerW: null,
    manualFuelM3s: null,
    bsfcLbHpHr: e.defaultBSFC,
    fuelDensityKgM3: e.fuelDensityKgM3,
    ...propDefaults(rankedPropellers(e, a)[0], e),
  };
  // A change of engine starts a fresh installation. Returning to the stock
  // engine restores the airframe reference even after a manual prop change.
  const candidates = solvablePropellers(a, stock, e, next);
  const prop =
    candidates.find(
      (p) => e.id === stock.id && p.id === a.defaultPropellerId,
    ) ?? candidates[0];
  return tripDefaults(
    a,
    stock,
    e,
    prop ? { ...next, ...propDefaults(prop, e) } : next,
  );
}
