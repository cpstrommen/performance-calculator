import { referenceEmptyCG } from "./loading";
import { propellers } from "./propeller";
import type { Aircraft, Engine, Propeller, Scenario } from "./types";
import { U } from "./units";

// Preliminary mass budget, not measured installation data. Source anchors and
// assumptions are listed in docs/PROPULSION.md. Prefer catalog engine weights.
function engineMassKg(e: Engine) {
  if (e.dryMassKg) return e.dryMassKg;
  const hp = e.ratedPowerW / U.hp;
  if (e.kind === "turboprop")
    return e.id === "tpr150" ? 62 : 143 + 0.075 * (hp - 680);
  const families: [RegExp, number][] = [
    [/^io360-a1a-rajay/, 350],
    [/^io360-(a|c)|^aeio360/, 324],
    [/^io360/, 300],
    [/^o360/, 290],
    [/^io390/, 315],
    [/^rotax582/, 65],
    [/^rotax912/, 135],
    [/^rotax914/, 145],
    [/^rotax91/, 185],
    [/^aerovee-turbo/, 185],
    [/^aerovee/, 160],
    [/^jabiru2200/, 135],
    [/^jabiru3300/, 180],
    [/^o235/, 245],
    [/^o290/, 265],
    [/^o320/, 275],
    [/^titan/, 280],
    [/^o200/, 200],
    [/^io240/, 240],
    [/^(a65|a75|c85|c90)/, 175],
    [/^(c125|c145|o300|go300)/, 275],
    [/^(e185|e225)/, 330],
    [/^o470/, 405],
    [/^io470/, 430],
    [/^io520/, 455],
    [/^io550/, 435],
    [/^tsio360/, 450],
    [/^tsio520/, 465],
    [/^gtsio520/, 575],
    [/^tsio550/, 530],
    [/^o540/, 395],
    [/^io540/, 440],
    [/^t(io|eo)540/, 520],
    [/^to360/, 350],
    [/^cd170/, 345],
    [/^ae300/, 410],
    [/^porsche/, 440],
    [/^franklin/, 285],
    [/^jacobs/, 510],
    [/^w670/, 465],
  ];
  return (
    (families.find(([pattern]) => pattern.test(e.id))?.[1] ?? 100 + 1.1 * hp) *
    U.lb
  );
}

// Reference pounds at catalog diameter. A diameter change scales the blade
// budget by area, leaving the nominal hub portion unchanged.
function propMassKg(prop: Propeller, diameterM: number) {
  const referenceLb: Record<string, number> = {
    "hartzell-f7497": 58.5,
    "hartzell-blended": 58.5,
    "whirlwind300-72": 36,
    "whirlwind300-77": 43,
    "whirlwind330-72": 39,
    "whirlwind330-73": 40,
    "mccauley-182-82": 77,
    "mccauley-185-82": 83,
    "airmaster-332": 27,
    "sensenich-ground": 14,
    "hartzell-pt6-96": 125,
    "hartzell-pt6-101": 145,
    "mt-p2006-family": 30,
    "mtv14-195-4": 58,
    "mt-p2012-3": 65,
    "mtv9-188": 47,
  };
  const lb = referenceLb[prop.id] ?? 34 * (prop.diameterM / (72 * U.inch)) ** 2;
  return lb * U.lb * (0.35 + 0.65 * (diameterM / prop.diameterM) ** 2);
}

function assembly(e: Engine, prop: Propeller, diameterM: number) {
  const engine = engineMassKg(e);
  const allowance = e.id.startsWith("rotax") ? 0.25 : 0.15;
  const powerplant = engine * (1 + allowance);
  const propeller = e.kind === "jet" ? 0 : propMassKg(prop, diameterM);
  return {
    massKg: powerplant + propeller,
    propFraction: propeller / (powerplant + propeller),
  };
}

export function assemblyDefaults(
  a: Aircraft,
  stock: Engine,
  engine: Engine,
  s: Scenario,
) {
  const original = propellers.find((p) => p.id === a.defaultPropellerId)!;
  const selected = propellers.find((p) => p.id === s.propellerId)!;
  const removed = assembly(stock, original, original.diameterM);
  const replacement = assembly(engine, selected, s.propDiameterM);
  const count = a.engineCount ?? 1;
  // Use the catalog empty CG as a datum anchor independent of user edits.
  // Nacelles are nearer the wing than a tractor nose. The SubSonex jet is aft.
  const referenceCG = referenceEmptyCG(a);
  const chord = a.wingAreaM2 / a.spanM;
  const forwardChords = stock.kind === "jet" ? -1 : count === 2 ? 0.55 : 1.05;
  return {
    removedMassKg: count * removed.massKg,
    removedArmM:
      referenceCG -
      forwardChords * chord -
      removed.propFraction * 0.3 * original.diameterM,
    newMassKg: count * replacement.massKg,
  };
}
