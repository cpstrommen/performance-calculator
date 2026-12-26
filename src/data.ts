import { referenceEmptyCG } from "./core/loading";
import { tripDefaults } from "./core/mission";
import { propDefaults, propellers } from "./core/propeller";
import rawModels from "../data/models.json";

import type { Aircraft, Engine, Scenario, Source } from "./core/types";
import { U } from "./core/units";
import {
  aeroModel,
  fitClimbPowerFactor,
  pressureDefaults,
  piston,
  validateScenario,
} from "./core/performance";

export const MODEL_VERSION = rawModels.version;
export const sources = rawModels.sources as Record<
  string,
  Pick<Source, "title" | "url">
>;

export const aircraft = rawModels.aircraft as Aircraft[];
export const engines = rawModels.engines as Engine[];
export const benchmarks = rawModels.benchmarks;
export const climbBenchmarks = rawModels.climbBenchmarks;

export function validateModels() {
  if (rawModels.schemaVersion !== 1)
    throw new Error("Unsupported model-data version.");
  if (
    new Set(aircraft.map((a) => a.id)).size !== aircraft.length ||
    new Set(engines.map((e) => e.id)).size !== engines.length
  )
    throw new Error("Duplicate aircraft/engine IDs.");
  for (const p of propellers) {
    if (
      ![p.diameterM, p.chordRatio, p.pitchDeg, p.blades].every(
        (x) => Number.isFinite(x) && x > 0,
      )
    )
      throw new Error(`Invalid propeller: ${p.id}`);
    for (const id of p.sources)
      if (!sources[id]) throw new Error(`Unknown propeller source: ${id}`);
  }
  for (const a of aircraft) {
    if (a.engineCount !== undefined && ![1, 2].includes(a.engineCount))
      throw new Error(`Invalid engine count: ${a.id}`);
    if (!propellers.some((p) => p.id === a.defaultPropellerId))
      throw new Error(`Unknown baseline propeller: ${a.id}`);
    if (!engines.some((e) => e.id === a.engineId))
      throw new Error(`Unknown baseline engine: ${a.id}`);
    if (
      ![
        a.wingAreaM2,
        a.spanM,
        a.maxMassKg,
        a.exampleEmptyMassKg,
        a.fuelCapacityM3,
      ].every((x) => Number.isFinite(x) && x > 0)
    )
      throw new Error(`Invalid geometry or weights: ${a.id}`);
    if (a.exampleEmptyMassKg >= a.maxMassKg || a.cgEnvelope.length < 2)
      throw new Error(`Invalid loading reference: ${a.id}`);
    for (let i = 0; i < a.cgEnvelope.length; i++) {
      const v = a.cgEnvelope[i];
      if (
        ![v.massKg, v.forwardM, v.aftM].every(Number.isFinite) ||
        v.forwardM >= v.aftM ||
        (i && v.massKg <= a.cgEnvelope[i - 1].massKg)
      )
        throw new Error(`Invalid CG envelope: ${a.id}`);
    }
    if (a.reference && !sources[a.reference.source])
      throw new Error(`Unknown reference: ${a.id}`);
    if (
      a.climbReference &&
      (!sources[a.climbReference.source] ||
        ![
          a.climbReference.altitudeM,
          a.climbReference.massKg,
          a.climbReference.rateMs,
        ].every(Number.isFinite))
    )
      throw new Error(`Invalid climb reference: ${a.id}`);
  }
  for (const item of [...aircraft, ...engines])
    for (const source of item.sources)
      if (!sources[source]) throw new Error(`Unknown source: ${source}`);
  for (const e of engines)
    if (
      !Number.isFinite(e.ratedPowerW) ||
      (e.ratedPowerW <= 0 && e.kind !== "jet")
    )
      throw new Error(`Invalid engine rating: ${e.id}`);
}
validateModels();

export function defaultScenario(a: Aircraft): Scenario {
  const stock = engines.find((e) => e.id === a.engineId)!;
  const stationMasses = Object.fromEntries(
    a.stations.map((station) => [
      station.id,
      station.id === "pilot"
        ? 180 * U.lb
        : station.id === "passenger"
          ? 140 * U.lb
          : station.id === "baggage"
            ? 20 * U.lb
            : 0,
    ]),
  );
  const stallReference = a.cleanStallCASMs ?? a.cleanStallEASMs;
  const cleanCLMax = stallReference
    ? (2 * a.maxMassKg * U.g) / (1.225 * stallReference ** 2 * a.wingAreaM2)
    : 1.4;
  const scenario: Scenario = {
    aircraftId: a.id,
    engineId: a.engineId,
    atmosphere: {
      fieldElevationM: 0,
      surfaceTempC: 15,
      qnhPa: 101325,
      lapseKPerM: 0.0065,
      dewPointC: null,
    },
    altitudeM: 8000 * U.ft,
    emptyMassKg: a.exampleEmptyMassKg,
    emptyCGM: referenceEmptyCG(a),
    appliedSwap: null,
    stationMasses,
    stationArms: Object.fromEntries(
      a.stations.map((station) => [station.id, station.armM]),
    ),
    fuelM3: Math.max(
      0,
      Math.min(
        a.fuelCapacityM3,
        (0.95 *
          (a.maxMassKg -
            a.exampleEmptyMassKg -
            Object.values(stationMasses).reduce((a, b) => a + b, 0))) /
          stock.fuelDensityKgM3,
      ),
    ),
    fuelDensityKgM3: stock.fuelDensityKgM3,
    reserveSeconds: 45 * 60,
    powerFraction: stock.defaultPowerFraction ?? 0.65,
    objective: "fast",
    ...pressureDefaults(stock),
    mixture: a.family === "Mooney" ? "power" : "economy",
    bsfcLbHpHr:
      a.id === "m20e"
        ? (10.8 * 6) / 149
        : a.id === "m20c"
          ? (10.7 * 6) / 133
          : a.id === "c172s"
            ? (8.6 * 6) / (180 * 0.61)
            : engines.find((e) => e.id === a.engineId)!.defaultBSFC,
    propEfficiency: 0.82,
    ...propDefaults(
      propellers.find((p) => p.id === a.defaultPropellerId)!,
      engines.find((e) => e.id === a.engineId)!,
    ),
    climbPowerFactor: 0.7,
    oswald: 0.8,
    cleanCLMax,
    cd0Override: null,
    windMs: 0,
    missionDistanceM: 300 * U.nm,
    autoClimbSpeed: true,
    autoDescentSpeed: true,
    autoDescentFuel: true,
    climbSpeedEASMs:
      1.3 *
      Math.sqrt((2 * a.maxMassKg * U.g) / (1.225 * a.wingAreaM2 * cleanCLMax)),
    descentSpeedMs: a.reference?.tasMs ?? 100 * U.knot,
    manualPowerW: null,
    manualFuelM3s: null,
    flapPosition: "auto",
    gearDown: false,
    gearDragDelta: 0.02,
    bankDeg: 30,
    taxiFuelM3: 0.5 * U.gal,
    destinationElevationM: 0,
    descentRateMs: ((a.id === "pa28-236" ? 1000 : 500) * U.ft) / 60,
    descentFuelM3s: 0,
  };
  scenario.climbPowerFactor = fitClimbPowerFactor(
    a,
    stock,
    aeroModel(a, stock, scenario),
  );
  return tripDefaults(a, stock, stock, scenario);
}

export interface SavedScenario {
  schemaVersion: 2;
  modelVersion: string;
  name: string;
  scenario: Scenario;
}
export function decodeScenario(value: unknown): SavedScenario {
  if (!value || typeof value !== "object")
    throw new Error("Choose a scenario JSON export.");
  let candidate = value as Record<string, unknown>;
  if (
    candidate.schemaVersion === 1 &&
    candidate.modelVersion === "2026.12.12.2"
  ) {
    const old = candidate.scenario as Scenario;
    const a = aircraft.find((a) => a.id === old?.aircraftId);
    const e = engines.find((e) => e.id === old?.engineId);
    if (!a || !e) throw new Error("Unknown aircraft or engine.");
    candidate = {
      ...candidate,
      schemaVersion: 2,
      modelVersion: MODEL_VERSION,
      scenario: {
        ...propDefaults(
          propellers.find((p) => p.id === a.defaultPropellerId)!,
          e,
        ),
        ...old,
      },
    };
  }
  if (
    candidate.schemaVersion === 2 &&
    [
      "2026.12.12.3",
      "2026.12.12.4",
      "2026.12.12.5",
      "2026.12.12.6",
      "2026.12.24.1",
    ].includes(String(candidate.modelVersion))
  )
    candidate = { ...candidate, modelVersion: MODEL_VERSION };
  if (candidate.schemaVersion !== 2 || candidate.modelVersion !== MODEL_VERSION)
    throw new Error("Scenario version does not match this dataset.");
  if (typeof candidate.name !== "string" || candidate.name.length > 120)
    throw new Error("Invalid scenario name.");
  let s = candidate.scenario as Scenario;
  if (!s || typeof s !== "object")
    throw new Error("Scenario inputs are missing.");
  // Older exports stored a signed change, or assumed equal elevations.
  if (!Object.hasOwn(s, "destinationElevationM")) {
    const { destinationDeltaM = 0, ...legacy } = s as Scenario & {
      destinationDeltaM?: number;
    };
    if (!Number.isFinite(destinationDeltaM))
      throw new Error("Invalid destination elevation.");
    s = {
      ...legacy,
      destinationElevationM: s.atmosphere.fieldElevationM + destinationDeltaM,
    };
    candidate = { ...candidate, scenario: s };
  }
  const a = aircraft.find((x) => x.id === s.aircraftId);
  const selected = engines.find((x) => x.id === s.engineId);
  if (!a || !selected) throw new Error("Unknown aircraft or engine.");
  const sample = defaultScenario(a);
  if (!Object.hasOwn(s, "flapPosition")) {
    s = { ...s, flapPosition: "auto" };
    candidate = { ...candidate, scenario: s };
  }
  if (!Object.hasOwn(s, "appliedSwap")) {
    s = { ...s, appliedSwap: null };
    candidate = { ...candidate, scenario: s };
  }
  const swap = s.appliedSwap;
  if (
    swap !== null &&
    (!swap ||
      typeof swap !== "object" ||
      !engines.some((e) => e.id === swap.engineId) ||
      !propellers.some((p) => p.id === swap.propellerId) ||
      ![swap.originalMassKg, swap.originalCGM, swap.propDiameterM].every(
        Number.isFinite,
      ) ||
      swap.originalMassKg <= 0 ||
      swap.propDiameterM <= 0 ||
      ![
        swap.removedMassKg,
        swap.newMassKg,
        swap.removedArmM,
        swap.newArmM,
        swap.mountOffsetM,
      ].every((v) => v === null || Number.isFinite(v)) ||
      (swap.removedMassKg !== null &&
        (swap.removedMassKg <= 0 ||
          swap.removedMassKg >= swap.originalMassKg)) ||
      (swap.newMassKg !== null && swap.newMassKg <= 0))
  )
    throw new Error("Invalid assembly inputs.");
  if (!Object.hasOwn(s, "autoDescentSpeed")) {
    const oldClimb = Math.max(
      (a.id === "c172s" ? 80 : 95) * U.knot,
      1.3 *
        Math.sqrt(
          (2 * a.maxMassKg * U.g) / (1.225 * a.wingAreaM2 * s.cleanCLMax),
        ),
    );
    const upgrade = {
      ...pressureDefaults(selected),
      autoClimbSpeed: Math.abs(oldClimb - s.climbSpeedEASMs) < 1e-6,
      autoDescentFuel: Math.abs(s.descentFuelM3s - (3 * U.gal) / 3600) < 1e-12,
      autoDescentSpeed: true,
      descentSpeedMs: sample.descentSpeedMs,
    };
    s = { ...upgrade, ...s };
    candidate = { ...candidate, scenario: s };
  }
  if (
    Object.keys(s).some((k) => !(k in sample)) ||
    Object.keys(sample).some((k) => !(k in s))
  )
    throw new Error("Scenario fields do not match the expected format.");
  if (
    ![
      "selected",
      "range",
      "endurance",
      "fast",
      "optimized",
      "controls",
    ].includes(s.objective) ||
    (s.objective === "controls" && !piston(selected)) ||
    ![s.autoClimbSpeed, s.autoDescentFuel, s.autoDescentSpeed].every(
      (x) => typeof x === "boolean",
    ) ||
    !["economy", "power", "rich"].includes(s.mixture) ||
    typeof s.gearDown !== "boolean"
  )
    throw new Error("Invalid operating controls.");
  for (const k of ["stationMasses", "stationArms"] as const) {
    if (!s[k] || typeof s[k] !== "object" || Array.isArray(s[k]))
      throw new Error("Loading stations are missing.");
    const allowed = a.stations.map((station) => station.id);
    if (
      Object.keys(s[k]).some((key) => !allowed.includes(key)) ||
      allowed.some((key) => typeof s[k][key] !== "number")
    )
      throw new Error("Invalid loading station.");
  }
  if (
    !s.atmosphere ||
    typeof s.atmosphere !== "object" ||
    Object.keys(sample.atmosphere).some((k) => !(k in s.atmosphere)) ||
    Object.keys(s.atmosphere).some(
      (k) => k !== "layers" && !(k in sample.atmosphere),
    )
  )
    throw new Error("Weather inputs are incomplete.");
  if (
    s.atmosphere.dewPointC !== null &&
    typeof s.atmosphere.dewPointC !== "number"
  )
    throw new Error("Invalid dew point.");
  for (const key of ["manualPowerW", "manualFuelM3s", "cd0Override"] as const)
    if (s[key] !== null && typeof s[key] !== "number")
      throw new Error("Invalid optional input.");
  const errors = validateScenario(a, s);
  if (errors.length) throw new Error(errors[0]);
  // Copy through JSON to retain plain serializable input records only.
  return JSON.parse(JSON.stringify(candidate)) as SavedScenario;
}
export function saveEnvelope(
  scenario: Scenario,
  name = "Untitled scenario",
): SavedScenario {
  return {
    schemaVersion: 2,
    modelVersion: MODEL_VERSION,
    name,
    scenario: structuredClone(scenario),
  };
}
