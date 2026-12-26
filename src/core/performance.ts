import { flapSetting, flapEffects, flapLimit } from "./flaps";
import {
  activeControls,
  propDefaults,
  propellers,
  propellerPoint,
} from "./propeller";
import { windAt, atmosphereAt, casToTas, isa } from "./atmosphere";
import { loading } from "./loading";
import type {
  AeroModel,
  Aircraft,
  Atmosphere,
  Engine,
  FlightPoint,
  Scenario,
} from "./types";
import { clamp, safeNumericInput, U } from "./units";

export function validateScenario(a: Aircraft, s: Scenario): string[] {
  const errors: string[] = [];
  if (!flapSetting(s))
    errors.push("Choose a flap position available on this airframe.");
  const finite = [
    s.altitudeM,
    s.emptyMassKg,
    s.emptyCGM,
    s.fuelM3,
    s.fuelDensityKgM3,
    s.reserveSeconds,
    s.manifoldPressurePa,
    s.ratedManifoldPa,
    s.descentSpeedMs,
    s.powerFraction,
    s.bsfcLbHpHr,
    s.propEfficiency,
    s.propDiameterM,
    s.propRPM,
    s.propPitchDeg,
    s.propMinPitchDeg,
    s.propMaxPitchDeg,
    s.engineMaxRPM,
    s.reductionRatio,
    s.climbPowerFactor,
    s.oswald,
    s.cleanCLMax,
    s.windMs,
    s.missionDistanceM,
    s.climbSpeedEASMs,
    s.gearDragDelta,
    s.bankDeg,
    s.taxiFuelM3,
    s.destinationElevationM,
    s.descentRateMs,
    s.descentFuelM3s,
    ...Object.values(s.stationMasses),
    ...Object.values(s.stationArms),
  ];
  if (!finite.every(safeNumericInput))
    return ["Complete the numeric inputs before calculating."];
  if (
    s.emptyMassKg <= 0 ||
    s.fuelM3 < 0 ||
    Object.values(s.stationMasses).some((m) => m < 0)
  )
    errors.push(
      "Weights and fuel must be nonnegative, with a positive empty weight.",
    );
  if (s.fuelM3 > a.fuelCapacityM3 + 1e-9)
    errors.push("Fuel exceeds the selected tank capacity.");
  if (s.fuelDensityKgM3 < 500 || s.fuelDensityKgM3 > 1000)
    errors.push("Fuel density must be between 500 and 1000 kg/m³.");
  if (
    !propellers.some((p) => p.id === s.propellerId) ||
    ![
      "fixed",
      "ground-adjustable",
      "constant-speed",
      "variable-pitch",
    ].includes(s.propControl)
  )
    errors.push("Select a propeller and control mode.");
  if (
    s.propDiameterM < 0.5 ||
    s.propDiameterM > 4 ||
    s.propRPM < 300 ||
    s.propRPM > 6000 ||
    s.engineMaxRPM < 500 ||
    s.engineMaxRPM > 12000 ||
    s.reductionRatio < 0.5 ||
    s.reductionRatio > 10 ||
    s.propPitchDeg < 5 ||
    s.propPitchDeg > 60 ||
    s.propMinPitchDeg < 5 ||
    s.propMaxPitchDeg > 60 ||
    s.propMinPitchDeg >= s.propMaxPitchDeg
  )
    errors.push(
      "Check propeller diameter, RPM, pitch range and reduction ratio.",
    );
  if (s.ratedManifoldPa <= 0 || s.manifoldPressurePa <= 0)
    errors.push("Manifold pressure must be positive.");
  if (s.powerFraction < 0.2 || s.powerFraction > 1)
    errors.push("Requested power must be 20–100% of the engine rating.");
  if (s.bsfcLbHpHr < 0.3 || s.bsfcLbHpHr > 1.5)
    errors.push("BSFC must be 0.30–1.50 lb/(hp·h).");
  if (
    s.propEfficiency < 0.4 ||
    s.propEfficiency > 0.9 ||
    s.climbPowerFactor < 0.3 ||
    s.climbPowerFactor > 0.9 ||
    s.oswald < 0.4 ||
    s.oswald > 1 ||
    s.cleanCLMax < 0.6 ||
    s.cleanCLMax > 3
  )
    errors.push(
      "Check propeller efficiency, span efficiency or maximum lift coefficient.",
    );
  if (
    s.reserveSeconds < 0 ||
    s.reserveSeconds > 14400 ||
    s.missionDistanceM < 0 ||
    s.missionDistanceM > 5000 * U.nm ||
    Math.abs(s.windMs) > 100 * U.knot
  )
    errors.push("Check reserve, trip distance or wind.");
  if (s.altitudeM < s.atmosphere.fieldElevationM)
    errors.push("Cruise altitude must be at or above the departure elevation.");
  if (
    s.climbSpeedEASMs <= 0 ||
    s.descentRateMs <= 0 ||
    s.descentSpeedMs <= 0 ||
    s.taxiFuelM3 < 0 ||
    s.descentFuelM3s < 0 ||
    s.bankDeg < 0 ||
    s.bankDeg > 60 ||
    s.gearDragDelta < 0 ||
    s.gearDragDelta > 0.15
  )
    errors.push("Check climb/descent settings, bank angle or added gear drag.");
  if (
    s.cd0Override !== null &&
    (!Number.isFinite(s.cd0Override) ||
      s.cd0Override < 0.005 ||
      s.cd0Override > 0.15)
  )
    errors.push("Custom parasite drag coefficient must be 0.005–0.15.");
  if (
    s.manualPowerW !== null &&
    (!Number.isFinite(s.manualPowerW) || s.manualPowerW <= 0)
  )
    errors.push("Manual shaft power must be positive.");
  if (
    s.manualFuelM3s !== null &&
    (!Number.isFinite(s.manualFuelM3s) || s.manualFuelM3s <= 0)
  )
    errors.push("Manual fuel flow must be positive.");
  for (const station of a.stations)
    if (station.maxKg && s.stationMasses[station.id] > station.maxKg)
      errors.push(`${station.name} exceeds its published station limit.`);
  for (const station of a.stations) {
    const arm = s.stationArms[station.id] ?? station.armM;
    if (
      (station.minArmM !== undefined && arm < station.minArmM) ||
      (station.maxArmM !== undefined && arm > station.maxArmM)
    )
      errors.push(
        `${station.name} arm is outside the published station range.`,
      );
  }
  if (
    s.manualFuelM3s !== null &&
    (s.objective === "range" || s.objective === "endurance")
  )
    errors.push(
      "A single entered fuel-flow point cannot support power optimization. Select an operating point.",
    );
  try {
    atmosphereAt(s.atmosphere, s.altitudeM);
  } catch (e) {
    errors.push((e as Error).message);
  }
  return errors;
}

export function aeroModel(
  a: Aircraft,
  stockEngine: Engine,
  s: Scenario,
): AeroModel {
  const aspectRatio = a.spanM ** 2 / a.wingAreaM2;
  const inducedK = 1 / (Math.PI * s.oswald * aspectRatio);
  let cd0 = s.cd0Override ?? a.cd0Default ?? null;
  if (cd0 === null) {
    const ref = a.reference;
    if (!ref)
      throw new Error(
        "Enter a parasite drag coefficient or a supported cruise reference.",
      );
    const q = 0.5 * isa(ref.altitudeM).density * ref.tasMs ** 2;
    const cl = (ref.massKg * U.g) / (q * a.wingAreaM2);
    // Always fit with the stock propeller controls, independent of the user's selected propeller.
    const standard = isa(ref.altitudeM);
    const refAt: Atmosphere = {
      ...standard,
      densityRatio: standard.density / 1.225,
      soundSpeed: Math.sqrt((1.4 * standard.pressurePa) / standard.density),
      pressureAltitudeM: ref.altitudeM,
      densityAltitudeM: ref.altitudeM,
    };
    const baseline = {
      ...s,
      ...propDefaults(
        propellers.find((p) => p.id === a.defaultPropellerId)!,
        stockEngine,
      ),
      propEfficiency: 0.82,
      manualPowerW: null,
    };
    const refProp = propellerPoint(
      stockEngine,
      refAt,
      baseline,
      ref.tasMs,
      stockEngine.ratedPowerW * ref.powerFraction,
      availablePower(stockEngine, refAt, { ...baseline, manualPowerW: null }) ??
        stockEngine.ratedPowerW,
    );
    const dragAtReference = refProp.thrustN * (a.engineCount ?? 1);
    cd0 = dragAtReference / (q * a.wingAreaM2) - inducedK * cl ** 2;
  }
  if (cd0 <= 0 || !Number.isFinite(cd0))
    throw new Error(
      "The reference and efficiency assumptions do not produce a physical drag polar.",
    );
  const flaps = flapEffects(s);
  return {
    cd0: cd0 + flaps.drag + (s.gearDown ? s.gearDragDelta : 0),
    inducedK,
    clMax: flaps.clMax,
    aspectRatio,
    method:
      s.cd0Override === null
        ? a.reference
          ? "Cruise-calibrated drag and blade-element propeller model"
          : "Reference drag polar and blade-element propeller model"
        : "User-supplied drag polar",
  };
}

export function availablePower(
  e: Engine,
  at: Atmosphere,
  s: Scenario,
): number | null {
  if (e.kind === "jet") return null;
  if (s.manualPowerW !== null) return s.manualPowerW;
  if (e.turboNormalizer) {
    const n = e.turboNormalizer;
    if (at.pressureAltitudeM < n.engagementAltitudeM)
      return e.ratedPowerW * clamp(1.132 * at.densityRatio - 0.132, 0, 1);
    const map =
      at.pressureAltitudeM <= n.upperBandAltitudeM
        ? n.lowBandMAPInHg
        : n.highBandMAPInHg;
    const lapse =
      at.pressureAltitudeM <= n.ceilingM
        ? 1
        : clamp(
            (1.132 * at.densityRatio - 0.132) /
              ((1.132 * isa(n.ceilingM).density) / 1.225 - 0.132),
            0,
            1,
          );
    return (
      e.ratedPowerW *
      (map / n.referenceMAPInHg) *
      (n.continuousRPM / (e.ratedRPM ?? 2700)) *
      lapse
    );
  }
  if (e.kind === "turbo" && e.criticalAltitudeM !== undefined) {
    const critical = isa(e.criticalAltitudeM).density / 1.225;
    return (
      e.ratedPowerW *
      clamp(
        (1.132 * at.densityRatio - 0.132) / (1.132 * critical - 0.132),
        0,
        1,
      )
    );
  }
  if (e.kind === "turboprop") {
    const reference = isa(e.flatRatingAltitudeM ?? 0).density / 1.225;
    return (
      e.ratedPowerW *
      Math.min(1, (at.densityRatio / reference) ** (e.lapseExponent ?? 0.8))
    );
  }
  if (e.kind !== "na") return null;
  // Gagg–Ferrar preliminary-design model for normally aspirated piston engines only.
  return e.ratedPowerW * clamp(1.132 * at.densityRatio - 0.132, 0, 1);
}
export const piston = (e: Engine) => e.kind === "na" || e.kind === "turbo";
export function pressureDefaults(e: Engine) {
  // Turbo engines without a specific MAP schedule use an editable reference.
  const ratedManifoldPa =
    (e.turboNormalizer?.referenceMAPInHg ?? (e.kind === "turbo" ? 36 : 29.92)) *
    U.inHg;
  return {
    ratedManifoldPa,
    manifoldPressurePa:
      (Math.round((7 * ratedManifoldPa) / U.inHg) * U.inHg) / 10,
  };
}
export function manifoldModel(e: Engine, at: Atmosphere, s: Scenario) {
  const normalizer = e.turboNormalizer,
    h = at.pressureAltitudeM;
  let limit = at.pressurePa,
    ratedRPM = e.ratedRPM ?? 2700;
  if (normalizer && h >= normalizer.engagementAltitudeM) {
    limit =
      (h <= normalizer.upperBandAltitudeM
        ? normalizer.lowBandMAPInHg
        : normalizer.highBandMAPInHg) * U.inHg;
    if (h > normalizer.ceilingM)
      limit *= at.pressurePa / isa(normalizer.ceilingM).pressurePa;
    ratedRPM = normalizer.continuousRPM;
  } else if (e.kind === "turbo" && !normalizer) {
    const critical = e.criticalAltitudeM ?? 0;
    limit =
      s.ratedManifoldPa * Math.min(1, at.pressurePa / isa(critical).pressurePa);
  }
  // Match the full-load torque approximation used by the blade solver.
  const rpmFactor = (rpm: number) =>
    Math.min(1, (rpm * s.reductionRatio) / (0.95 * ratedRPM));
  return { limit, rpmFactor };
}
export function mixtureSettings(mixture: Scenario["mixture"]) {
  return {
    mixture,
    bsfcLbHpHr: mixture === "rich" ? 0.6 : mixture === "power" ? 0.5 : 0.46,
  };
}

export const hasMixtureControl = (e: Engine) =>
  (e.kind === "na" || e.kind === "turbo") &&
  !e.automaticFuelControl &&
  e.category !== "Electronic Ignition (Rotax et al)";
export function fuelFlow(
  powerW: number,
  e: Engine,
  s: Scenario,
  fullRich = false,
): number {
  if (s.manualFuelM3s !== null) return s.manualFuelM3s;
  if (e.kind === "turboprop") {
    const fraction = powerW / e.ratedPowerW,
      idle = e.fuelIdleFraction ?? 0.12;
    const schedule = idle + (1 - idle) * fraction;
    const massFlow = e.fuelReference
      ? ((e.fuelReference.flowM3s * e.fuelDensityKgM3 * schedule) /
          (idle + ((1 - idle) * e.fuelReference.powerW) / e.ratedPowerW)) *
        (s.bsfcLbHpHr / e.defaultBSFC)
      : (((e.ratedPowerW / U.hp) * s.bsfcLbHpHr * U.lb) / 3600) * schedule;
    return massFlow / s.fuelDensityKgM3;
  }
  if (e.kind === "jet")
    throw new Error("A thrust/fuel model is required for this turbojet.");
  // Editable coefficient at this operating schedule, not an engine-specific mapped prediction.
  const coefficient =
    fullRich && hasMixtureControl(e)
      ? Math.max(0.58, s.bsfcLbHpHr)
      : s.bsfcLbHpHr;
  const kgPerSecond = ((powerW / U.hp) * coefficient * U.lb) / 3600;
  return kgPerSecond / s.fuelDensityKgM3;
}
export function stallEAS(
  massKg: number,
  a: Aircraft,
  m: AeroModel,
  loadFactor = 1,
) {
  return Math.sqrt(
    (2 * massKg * U.g * loadFactor) / (1.225 * a.wingAreaM2 * m.clMax),
  );
}
export function requiredPower(
  speedMs: number,
  massKg: number,
  a: Aircraft,
  m: AeroModel,
  at: Atmosphere,
  efficiency: number,
  loadFactor = 1,
) {
  if (speedMs <= 0)
    throw new Error(
      "Airspeed must be positive; this model does not calculate static thrust.",
    );
  const q = 0.5 * at.density * speedMs ** 2;
  const cl = (massKg * U.g * loadFactor) / (q * a.wingAreaM2);
  const dragN = q * a.wingAreaM2 * (m.cd0 + m.inducedK * cl ** 2);
  return (dragN * speedMs) / efficiency;
}
export function flapSpeed(s: Scenario, at: Atmosphere) {
  const limit = flapLimit(s);
  return Number.isFinite(limit) ? casToTas(limit, at) : Infinity;
}
export function speedLimit(a: Aircraft, at: Atmosphere, s?: Scenario) {
  const vne = a.vne
    ? a.vne.basis === "CAS"
      ? casToTas(a.vne.speedMs, at)
      : a.vne.speedMs
    : Infinity;
  return s ? Math.min(vne, flapSpeed(s, at)) : vne;
}
export const modelSpeedBound = (at: Atmosphere) =>
  Math.min(400 * U.knot, 0.65 * at.soundSpeed);
export function flightPoint(
  speedMs: number,
  powerW: number,
  massKg: number,
  a: Aircraft,
  e: Engine,
  m: AeroModel,
  at: Atmosphere,
  s: Scenario,
): FlightPoint {
  const propeller = propellerPoint(
    e,
    at,
    s,
    speedMs,
    powerW,
    availablePower(e, at, s) ?? powerW,
    s.objective === "optimized",
  );
  const count = a.engineCount ?? 1;
  powerW = propeller.powerW * count;
  const flow = count * fuelFlow(propeller.powerW, e, s);
  const reserveM3 = flow * s.reserveSeconds;
  const availableFuel = Math.max(0, s.fuelM3 - reserveM3);
  const groundSpeed = speedMs + windAt(s, s.altitudeM);
  const excessW =
    count * propeller.thrustN * speedMs -
    requiredPower(speedMs, massKg, a, m, at, 1);
  return {
    speedMs,
    propeller,
    easMs: speedMs * Math.sqrt(at.densityRatio),
    powerW,
    fuelM3s: flow,
    specificRange: groundSpeed > 0 ? groundSpeed / flow : 0,
    enduranceSeconds: availableFuel / flow,
    rangeM: (Math.max(0, groundSpeed) * availableFuel) / flow,
    stillAirRangeM: (speedMs * availableFuel) / flow,
    cruiseFuelM3: availableFuel,
    reserveFuelM3: reserveM3,
    climbMs: excessW / (massKg * U.g),
    fraction: powerW / (e.ratedPowerW * count),
    requestedFraction:
      s.manualPowerW !== null
        ? s.manualPowerW / e.ratedPowerW
        : s.powerFraction,
    aboveVfe: speedMs > flapSpeed(s, at) + 1e-6,
    aboveVne: speedMs > speedLimit(a, at) + 1e-6,
  };
}
// The same per-engine request drives both cruise equilibrium and the
// independent propulsion sweeps. Propeller limits are applied afterwards.
export function shaftSchedule(e: Engine, at: Atmosphere, s: Scenario) {
  const maximum = availablePower(e, at, s);
  if (maximum === null) return null;
  if (s.objective === "controls") {
    if (!piston(e)) return null;
    const { limit, rpmFactor } = manifoldModel(e, at, s);
    const rpm = Math.min(s.propRPM, s.engineMaxRPM / s.reductionRatio);
    s = {
      ...s,
      propControl: "constant-speed",
      powerFraction:
        (maximum / e.ratedPowerW) *
        rpmFactor(rpm) *
        Math.min(1, s.manifoldPressurePa / limit),
    };
  }
  const maxSchedule =
    s.manualPowerW !== null ||
    s.mixture === "rich" ||
    e.kind === "turboprop" ||
    !hasMixtureControl(e)
      ? maximum
      : Math.min(maximum, 0.75 * e.ratedPowerW);
  const target =
    s.manualPowerW !== null
      ? maximum
      : s.objective === "fast"
        ? maxSchedule
        : Math.min(s.powerFraction * e.ratedPowerW, maxSchedule);
  return { maximum, target, controls: s };
}
// Range optimization reads the wind at the scenario altitude. Move the
// weather and the operating point together for each altitude chart sample.
export function cruiseAtAltitude(
  a: Aircraft,
  e: Engine,
  m: AeroModel,
  massKg: number,
  s: Scenario,
  altitudeM: number,
) {
  return solveCruise(a, e, m, massKg, atmosphereAt(s.atmosphere, altitudeM), {
    ...s,
    altitudeM,
  });
}

export function solveCruise(
  a: Aircraft,
  e: Engine,
  m: AeroModel,
  massKg: number,
  at: Atmosphere,
  s: Scenario,
  previousSpeed?: number,
): FlightPoint | null {
  const schedule = shaftSchedule(e, at, s);
  if (!schedule) return null;
  const { maximum, target, controls } = schedule;
  s = controls;
  const low = (1.1 * stallEAS(massKg, a, m)) / Math.sqrt(at.densityRatio),
    high = modelSpeedBound(at);
  if (low >= high) return null;
  if (s.objective === "range" || s.objective === "endurance") {
    let best: FlightPoint | null = null;
    for (let percent = 35; percent <= 100; percent++) {
      const point = solveCruise(a, e, m, massKg, at, {
        ...s,
        objective: "selected",
        powerFraction: percent / 100,
      });
      if (
        !point ||
        point.aboveVfe ||
        (s.objective === "range" && point.specificRange <= 0)
      )
        continue;
      if (
        !best ||
        (s.objective === "range"
          ? point.specificRange > best.specificRange
          : point.fuelM3s < best.fuelM3s)
      )
        best = point;
    }
    return best;
  }
  const balance = (v: number) =>
    requiredPower(v, massKg, a, m, at, 1) -
    (a.engineCount ?? 1) *
      propellerPoint(e, at, s, v, target, maximum, s.objective === "optimized")
        .thrustN *
      v;
  function solution(root: number) {
    return flightPoint(root, target, massKg, a, e, m, at, {
      ...s,
      powerFraction:
        s.objective === "fast" ? target / e.ratedPowerW : s.powerFraction,
    });
  }
  // During cruise the only changing quantity between steps is fuel mass.
  // Follow the previous stable branch with a bracketed secant solve. If a
  // propeller limit creates a discontinuity, fall back to the full search.
  if (previousSpeed !== undefined) {
    let left = Math.max(low, previousSpeed - 0.05),
      right = Math.min(high, previousSpeed + 0.5);
    let fl = balance(left),
      fr = balance(right);
    for (let i = 0; i < 10 && fl <= 0 && fr > 0; i++) {
      const v = left - (fl * (right - left)) / (fr - fl);
      const f = balance(v);
      if (Math.abs(f) < 1e-6) return solution(v);
      if (f > 0) {
        right = v;
        fr = f;
      } else {
        left = v;
        fl = f;
      }
    }
  }
  let root: number | null = null,
    prevV = low,
    prev = balance(low);
  // The optimized curve evaluates many propeller settings at each speed.
  // Use a wider initial bracket there and retain the same root refinement.
  const step = s.objective === "optimized" ? 2 : 1;
  for (let v = low + step; v <= high + step; v += step) {
    const end = Math.min(v, high),
      f = balance(end);
    if (prev <= 0 && f >= 0) {
      let l = prevV,
        h = end;
      for (let k = 0; k < 40; k++) {
        const mid = (l + h) / 2;
        if (balance(mid) > 0) h = mid;
        else l = mid;
      }
      root = (l + h) / 2;
    }
    prev = f;
    prevV = end;
  }
  if (root === null) return null;
  return solution(root);
}
// The independently fitted climb installation factor is retained. Propeller changes
// scale useful power relative to the stock propeller at the same flight condition.
export function climbPower(
  a: Aircraft,
  e: Engine,
  at: Atmosphere,
  s: Scenario,
  speed: number,
  stock: Engine = e,
  requestedFraction = 1,
) {
  const maximum = availablePower(e, at, s);
  if (maximum === null) return null;
  const selected = propellerPoint(
    e,
    at,
    activeControls(s),
    speed,
    maximum * requestedFraction,
    maximum,
  );
  const baseline = {
    ...s,
    ...propDefaults(
      propellers.find((p) => p.id === a.defaultPropellerId)!,
      stock,
    ),
    propEfficiency: 0.82,
    manualPowerW: null,
  };
  const referencePower = availablePower(stock, at, baseline);
  const reference =
    referencePower === null
      ? null
      : propellerPoint(
          stock,
          at,
          baseline,
          speed,
          referencePower,
          referencePower,
        );
  const installationScale =
    reference && reference.thrustN * speed > 0
      ? (referencePower! * s.climbPowerFactor) / (reference.thrustN * speed)
      : 1;
  return {
    propellerThrustN: selected.thrustN,
    usefulW: Math.min(
      0.94 * selected.powerW * (a.engineCount ?? 1),
      selected.thrustN * speed * installationScale * (a.engineCount ?? 1),
    ),
    powerW: selected.powerW * (a.engineCount ?? 1),
  };
}

export function bestClimb(
  a: Aircraft,
  e: Engine,
  m: AeroModel,
  massKg: number,
  at: Atmosphere,
  s: Scenario,
  stock: Engine = e,
) {
  const p = availablePower(e, at, s);
  if (p === null) return null;
  let result = { rateMs: -Infinity, speedMs: 0 };
  const start = (1.2 * stallEAS(massKg, a, m)) / Math.sqrt(at.densityRatio);
  for (
    let v = start;
    v < Math.min(speedLimit(a, at, s), modelSpeedBound(at));
    v += 0.5
  ) {
    const useful = climbPower(a, e, at, s, v, stock)!;
    const rateMs =
      (useful.usefulW - requiredPower(v, massKg, a, m, at, 1)) / (massKg * U.g);
    if (rateMs > result.rateMs) result = { rateMs, speedMs: v };
  }
  return Number.isFinite(result.rateMs) ? result : null;
}
export function fitClimbPowerFactor(
  a: Aircraft,
  e: Engine,
  m: AeroModel,
): number {
  const ref = a.climbReference;
  if (!ref) return 0.7;
  const standard = isa(ref.altitudeM);
  const at: Atmosphere = {
    ...standard,
    densityRatio: standard.density / 1.225,
    soundSpeed: Math.sqrt((1.4 * standard.pressurePa) / standard.density),
    pressureAltitudeM: ref.altitudeM,
    densityAltitudeM: ref.altitudeM,
  };
  const clAtMinPower = Math.sqrt((3 * m.cd0) / m.inducedK);
  const speed = Math.max(
    Math.sqrt(
      (2 * ref.massKg * U.g) / (at.density * a.wingAreaM2 * clAtMinPower),
    ),
    (1.2 * stallEAS(ref.massKg, a, m)) / Math.sqrt(at.densityRatio),
  );
  const usefulDragPower = requiredPower(speed, ref.massKg, a, m, at, 1);
  const ratedAtAltitude =
    e.ratedPowerW *
    (a.engineCount ?? 1) *
    clamp(1.132 * at.densityRatio - 0.132, 0, 1);
  const factor =
    (ref.rateMs * ref.massKg * U.g + usefulDragPower) / ratedAtAltitude;
  if (factor < 0.3 || factor > 0.9)
    throw new Error(
      "The climb reference does not support the effective-power model.",
    );
  return factor;
}
export function glide(
  a: Aircraft,
  m: AeroModel,
  massKg: number,
  at: Atmosphere,
) {
  const cl = Math.sqrt(m.cd0 / m.inducedK);
  const speedMs = Math.sqrt(
    (2 * massKg * U.g) / (at.density * a.wingAreaM2 * cl),
  );
  const ratio = 1 / (2 * Math.sqrt(m.cd0 * m.inducedK));
  return { speedMs, ratio, sinkMs: speedMs / ratio }; // Configured airframe polar without stopped or windmilling propeller drag.
}
export function turn(speedMs: number, bankDeg: number) {
  const angle = (bankDeg * Math.PI) / 180;
  const loadFactor = 1 / Math.cos(angle);
  return {
    loadFactor,
    radiusM: bankDeg === 0 ? Infinity : speedMs ** 2 / (U.g * Math.tan(angle)),
    rateDegS: (((U.g * Math.tan(angle)) / speedMs) * 180) / Math.PI,
  };
}

export function analyze(
  a: Aircraft,
  stock: Engine,
  selected: Engine,
  s: Scenario,
) {
  const errors = validateScenario(a, s);
  if (
    selected.kind !== "jet" &&
    s.manualPowerW !== null &&
    s.manualPowerW > selected.ratedPowerW
  )
    errors.push(
      "Entered shaft power exceeds the selected engine reference rating.",
    );
  if (errors.length) return { errors, warnings: [] as string[], result: null };
  try {
    const load = loading(a, s),
      at = atmosphereAt(s.atmosphere, s.altitudeM),
      model = aeroModel(a, stock, s);
    const warnings: string[] = [];
    const power = availablePower(selected, at, s);
    if (selected.kind === "jet")
      warnings.push(
        "Turbojet thrust/fuel modelling is not implemented. Shaft-power and propeller calculations are unavailable for this selection.",
      );
    if (power === null && selected.kind !== "jet")
      warnings.push(
        "This engine needs entered shaft power and fuel flow at the selected condition.",
      );
    const point =
      power !== null
        ? solveCruise(a, selected, model, load.massKg, at, s)
        : null;
    if (
      s.objective === "controls" &&
      s.manifoldPressurePa > manifoldModel(selected, at, s).limit + 1
    )
      warnings.push(
        "Requested manifold pressure exceeds the modeled limit at this altitude. Using the available pressure.",
      );
    if (
      point &&
      s.objective === "optimized" &&
      point.propeller.powerW + 1 <
        Math.min(power ?? 0, s.powerFraction * selected.ratedPowerW) &&
      point.propeller.state !== "RPM limit"
    )
      warnings.push(
        "The propeller or engine limits delivered power at this setting.",
      );
    if (point?.aboveVfe)
      warnings.push(
        "Calculated TAS exceeds VFE for the selected flap position. Reduce power or retract the flaps.",
      );
    if (point?.aboveVne)
      warnings.push(
        "Calculated TAS exceeds the airframe VNE reference. Reduce power to remain within the reference envelope.",
      );
    if (point?.propeller.state === "RPM limit")
      warnings.push(
        "Propeller RPM limit reached; delivered shaft power is below the requested setting.",
      );
    if (
      power !== null &&
      s.manualPowerW === null &&
      s.powerFraction * selected.ratedPowerW > power &&
      (s.objective === "selected" || s.objective === "optimized")
    )
      warnings.push(
        "Requested power exceeds altitude capability; the solution uses available power.",
      );
    if (
      selected.kind !== "turboprop" &&
      hasMixtureControl(selected) &&
      s.mixture !== "rich" &&
      s.manualPowerW === null &&
      (point?.requestedFraction ?? s.powerFraction) > 0.75 &&
      ["selected", "optimized", "controls"].includes(s.objective)
    )
      warnings.push("Lean/best-power cruise is capped at 75% rated power.");
    return {
      errors,
      warnings,
      result: {
        load,
        at,
        model,
        point,
        power,
        glide: glide(a, model, load.massKg, at),
      },
    };
  } catch (e) {
    return {
      errors: [(e as Error).message],
      warnings: [] as string[],
      result: null,
    };
  }
}
