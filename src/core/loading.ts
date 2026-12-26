import type { Aircraft, LoadingPoint, Scenario } from "./types";
import { clamp, interpolate, safeNumericInput } from "./units";

export function referenceEmptyCG(a: Aircraft) {
  const cg = a.cgEnvelope[0];
  return cg.forwardM + (cg.aftM - cg.forwardM) * 0.25;
}

export function cgBoundsAtMass(aircraft: Aircraft, massKg: number) {
  const vertices = aircraft.cgEnvelope;
  const bounded = clamp(
    massKg,
    vertices[0].massKg,
    vertices[vertices.length - 1].massKg,
  );
  return {
    forwardM: interpolate(
      vertices.map((v) => [v.massKg, v.forwardM]),
      bounded,
    ),
    aftM: interpolate(
      vertices.map((v) => [v.massKg, v.aftM]),
      bounded,
    ),
  };
}
export function loading(
  aircraft: Aircraft,
  scenario: Scenario,
  fuelM3 = scenario.fuelM3,
): LoadingPoint {
  if (
    ![
      scenario.emptyMassKg,
      scenario.emptyCGM,
      scenario.fuelDensityKgM3,
      fuelM3,
      ...Object.values(scenario.stationMasses),
      ...Object.values(scenario.stationArms),
    ].every(safeNumericInput)
  )
    throw new Error("Enter finite loading values.");
  if (
    scenario.emptyMassKg <= 0 ||
    fuelM3 < 0 ||
    scenario.fuelDensityKgM3 <= 0 ||
    Object.values(scenario.stationMasses).some((m) => m < 0)
  )
    throw new Error(
      "Weights and fuel must be nonnegative; empty weight and fuel density must be positive.",
    );
  let massKg = scenario.emptyMassKg + fuelM3 * scenario.fuelDensityKgM3;
  let momentKgM =
    scenario.emptyMassKg * scenario.emptyCGM +
    fuelM3 * scenario.fuelDensityKgM3 * aircraft.fuelArmM;
  const stationIssues: string[] = [];
  if (fuelM3 > aircraft.fuelCapacityM3 + 1e-9)
    stationIssues.push("Fuel exceeds the selected tank capacity.");
  for (const station of aircraft.stations) {
    const m = scenario.stationMasses[station.id] || 0;
    const arm = scenario.stationArms[station.id] ?? station.armM;
    if (station.maxKg !== undefined && m > station.maxKg)
      stationIssues.push(
        `${station.name} exceeds its published station limit.`,
      );
    if (
      (station.minArmM !== undefined && arm < station.minArmM) ||
      (station.maxArmM !== undefined && arm > station.maxArmM)
    )
      stationIssues.push(
        `${station.name} arm is outside the published station range.`,
      );
    massKg += m;
    momentKgM += m * (scenario.stationArms[station.id] ?? station.armM);
  }
  if (!scenario.gearDown) momentKgM += aircraft.gearMomentKgM;
  const cgM = momentKgM / massKg;
  const { forwardM, aftM } = cgBoundsAtMass(aircraft, massKg);
  return {
    massKg,
    momentKgM,
    cgM,
    forwardM,
    aftM,
    inCG: cgM >= forwardM && cgM <= aftM,
    withinWeight: massKg <= aircraft.maxMassKg,
    stationIssues,
  };
}
export interface SwapInput {
  emptyMassKg: number;
  emptyCGM: number;
  removedMassKg: number;
  removedArmM: number;
  newMassKg: number;
  targetCGM: number;
  newCGFromMountM: number | null;
}
export function enginePosition(input: SwapInput) {
  const {
    emptyMassKg,
    emptyCGM,
    removedMassKg,
    removedArmM,
    newMassKg,
    targetCGM,
    newCGFromMountM,
  } = input;
  if (
    ![
      emptyMassKg,
      emptyCGM,
      removedMassKg,
      removedArmM,
      newMassKg,
      targetCGM,
    ].every(safeNumericInput)
  )
    throw new Error(
      "Enter the original and replacement assembly weights and positions.",
    );
  if (emptyMassKg <= removedMassKg || removedMassKg <= 0 || newMassKg <= 0)
    throw new Error(
      "Assembly weights must be positive and smaller than the baseline empty weight.",
    );
  if (newCGFromMountM !== null && !Number.isFinite(newCGFromMountM))
    throw new Error("Enter a finite mounting-plane offset.");
  const remainingMassKg = emptyMassKg - removedMassKg;
  const remainingMomentKgM =
    emptyMassKg * emptyCGM - removedMassKg * removedArmM;
  const newEmptyMassKg = remainingMassKg + newMassKg;
  const requiredArmM =
    (targetCGM * newEmptyMassKg - remainingMomentKgM) / newMassKg;
  return {
    requiredArmM,
    movementM: requiredArmM - removedArmM,
    newEmptyMassKg,
    remainingMassKg,
    remainingMomentKgM,
    mountArmM: newCGFromMountM === null ? null : requiredArmM - newCGFromMountM,
  };
}

// Forward moment balance for a known replacement location. Masses and arms
// refer to the complete installation, including both sides of a twin.
export function replacementCG(
  input: Pick<
    SwapInput,
    "emptyMassKg" | "emptyCGM" | "removedMassKg" | "removedArmM" | "newMassKg"
  >,
  newArmM: number,
) {
  const { emptyMassKg, emptyCGM, removedMassKg, removedArmM, newMassKg } =
    input;
  return (
    (emptyMassKg * emptyCGM -
      removedMassKg * removedArmM +
      newMassKg * newArmM) /
    (emptyMassKg - removedMassKg + newMassKg)
  );
}
