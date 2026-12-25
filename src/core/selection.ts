import type { Aircraft, Engine, Scenario } from "./types";
import { rankedPropellers, propDefaults } from "./propeller";
import { tripDefaults } from "./mission";
import { analyze, pressureDefaults, piston } from "./performance";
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
  // Use an engine-specific reference first, then retain a solvable current propeller.
  const candidates = solvablePropellers(a, stock, e, next);
  const prop =
    candidates.find((p) => p.id === e.preferredPropellerId) ??
    candidates.find((p) => p.id === current.propellerId) ??
    candidates[0];
  return tripDefaults(
    a,
    stock,
    e,
    prop ? { ...next, ...propDefaults(prop, e) } : next,
  );
}
