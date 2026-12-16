import { U } from "../core/units";
import { AIR, airDataAt, machFromCas, standardAtmosphere } from "./airdata";

export const classes = ["1", "2a", "2b", "3", "4", "R"] as const;
export type ProbeClass = (typeof classes)[number];
export const caseNames = {
  liquid: "Supercooled liquid",
  cycle: "Liquid cycling",
  mixed: "Mixed phase",
  crystal: "Ice crystals",
  rain: "Rain",
  deice: "Deicing",
};
type Stage = { lwc: number; iwc: number; seconds: number | null };
type CommonCase = {
  group: ProbeClass;
  name: string;
  pitot: number[];
  combined: number[];
  stages: Stage[];
  mvd?: [number, number];
  mmd?: [number, number];
};
export type ProbeCase = CommonCase &
  (
    | { kind: "rain"; kcas: number; altitudeBelow: number; satBelow: number }
    | {
        kind: Exclude<keyof typeof caseNames, "rain">;
        ktas: number;
        altitudeFt: number;
        sat: number;
        mach: number;
      }
  );
type Review = { mach: number; speedRatio: number; machDrop: number };
export interface ProbeLibrary {
  format: "aerfec-probe-v1";
  review: Review;
  cases: ProbeCase[];
}

const positive = (x: number) => Number.isFinite(x) && x > 0;
function validCase(c: ProbeCase) {
  const sizes = [c.mvd, c.mmd].every(
    (pair) =>
      pair === undefined ||
      (Array.isArray(pair) &&
        pair.length === 2 &&
        pair.every(positive) &&
        pair[0] <= pair[1]),
  );
  return (
    sizes &&
    classes.includes(c.group) &&
    typeof c.name === "string" &&
    c.name.length > 0 &&
    c.name.length <= 60 &&
    Object.hasOwn(caseNames, c.kind) &&
    [c.pitot, c.combined].every(
      (angles) =>
        Array.isArray(angles) &&
        angles.length > 0 &&
        angles.length <= 3 &&
        angles.every(Number.isFinite),
    ) &&
    Array.isArray(c.stages) &&
    c.stages.length > 0 &&
    c.stages.length <= 100 &&
    c.stages.every(
      (x) =>
        [x.lwc, x.iwc].every((n) => Number.isFinite(n) && n >= 0) &&
        x.lwc + x.iwc > 0 &&
        (c.kind === "deice" ? x.seconds === null : positive(x.seconds ?? 0)),
    ) &&
    (c.kind === "rain"
      ? positive(c.kcas) &&
        positive(c.altitudeBelow) &&
        Number.isFinite(c.satBelow) &&
        !!c.mvd
      : positive(c.ktas) &&
        positive(c.mach) &&
        Number.isFinite(c.sat) &&
        Number.isFinite(c.altitudeFt))
  );
}
export function readProbeLibrary(text: string): ProbeLibrary {
  const d: ProbeLibrary = JSON.parse(text);
  if (
    d.format !== "aerfec-probe-v1" ||
    ![d.review?.mach, d.review?.speedRatio, d.review?.machDrop].every(
      positive,
    ) ||
    !Array.isArray(d.cases) ||
    !d.cases.length ||
    d.cases.length > 500 ||
    !d.cases.every(validCase) ||
    new Set(d.cases.map((c) => c.group + "/" + c.name)).size !== d.cases.length
  )
    throw new Error("Invalid probe reference data.");
  return d;
}

export function altitudeRequired(c: ProbeCase) {
  return c.kind === "crystal" && c.group !== "2a";
}

function fromTas(ktas: number, altitudeFt: number, sat: number) {
  const sound = Math.sqrt(AIR.gamma * AIR.r * (sat + 273.15));
  if (!positive(ktas) || !positive(sound))
    throw new Error("Enter a positive true airspeed and valid temperature.");
  return airDataAt((ktas * U.knot) / sound, altitudeFt, sat, 1);
}
export function referenceCondition(
  c: ProbeCase,
  rainFt: number,
  rainSat: number,
) {
  if (c.kind !== "rain") return fromTas(c.ktas, c.altitudeFt, c.sat);
  if (!(rainFt < c.altitudeBelow && rainSat < c.satBelow))
    throw new Error(
      "Choose rain altitude and temperature within the indicated bounds.",
    );
  return airDataAt(
    machFromCas(c.kcas, standardAtmosphere(rainFt * U.ft).pressurePa),
    rainFt,
    rainSat,
    1,
  );
}
export type Constraint = { ktas: number } | { sat: number };
const cp = (AIR.gamma * AIR.r) / (AIR.gamma - 1);
export function probeRun(
  c: ProbeCase,
  limits: Review,
  factor: number,
  rainFt: number,
  rainSat: number,
  constraint?: Constraint,
  testFt?: number,
) {
  if (!positive(factor))
    throw new Error("Specify a positive installation concentration factor.");
  const ref = referenceCondition(c, rainFt, rainSat);
  const altitude = testFt ?? ref.pressureAltitude;
  if (altitude !== ref.pressureAltitude && altitudeRequired(c))
    throw new Error("This ice-crystal case requires its reference altitude.");
  if (c.kind === "rain" && (constraint || altitude !== ref.pressureAltitude))
    throw new Error(
      "Select rain conditions using the specified calibrated speed.",
    );
  // Ideal stagnation temperature. Recovery of an individual sensor does not
  // change the reference energy or the water mass crossing the test section.
  const tat = ref.tat;
  const ktas =
    constraint === undefined
      ? ref.ktas
      : "ktas" in constraint
        ? constraint.ktas
        : Math.sqrt(2 * cp * (tat - constraint.sat)) / U.knot;
  const sat =
    constraint === undefined
      ? ref.sat
      : "sat" in constraint
        ? constraint.sat
        : tat - (ktas * U.knot) ** 2 / (2 * cp);
  const test = fromTas(ktas, altitude, sat);
  const ratio = test.ktas / ref.ktas;
  const review =
    !!constraint &&
    c.kind !== "rain" &&
    (c.mach <= limits.mach
      ? ratio <= limits.speedRatio + 1e-10
      : c.mach - test.mach >= limits.machDrop - 1e-10);
  const stages = c.stages.map((stage) => {
    const lwc = stage.lwc / ratio,
      iwc = stage.iwc / ratio;
    const localLwc = lwc * factor,
      localIwc = iwc * factor;
    return {
      ...stage,
      scaledLwc: lwc,
      scaledIwc: iwc,
      localLwc,
      localIwc,
      flux: ((localLwc + localIwc) * test.ktas * U.knot) / 1000,
    };
  });
  return { ref, test, review, stages };
}
