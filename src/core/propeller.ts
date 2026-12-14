import catalog from "../../data/propellers.json";
import type {
  Aircraft,
  Atmosphere,
  Engine,
  Propeller,
  PropellerPoint,
  Scenario,
} from "./types";
import { clamp } from "./units";
export const propellers = catalog as Propeller[];
export function rankedPropellers(e: Engine, a: Aircraft) {
  const score = (p: Propeller) =>
    (p.id === e.preferredPropellerId ? 200 : 0) +
    (p.engines.includes(e.id) ? 100 : 0) +
    (e.id === a.engineId && p.aircraft.includes(a.id) ? 20 : 0) +
    (e.id === a.engineId && p.id === a.defaultPropellerId ? 10 : 0);
  return [...propellers].sort(
    (p, q) => score(q) - score(p) || p.name.localeCompare(q.name),
  );
}
export function propDefaults(p: Propeller, e: Engine) {
  const ratio = e.reductionRatio ?? 1,
    rated = e.ratedRPM ?? 2700;
  return {
    propellerId: p.id,
    propControl: p.control,
    propDiameterM: p.diameterM,
    propPitchDeg: p.pitchDeg,
    propRPM: Math.min(e.defaultPropRPM ?? 2700, rated / ratio),
    propMinPitchDeg: 10,
    propMaxPitchDeg: 50,
    engineMaxRPM: rated,
    reductionRatio: ratio,
  };
}
// Dimensionless blade-element maps: n=1 rev/s, D=1 m, rho=1 kg/m³.
// Section geometry is a generic parameterization, not a manufacturer's measured map.
const cache = new Map<string, { ct: number; cp: number }[]>();
const STEP = 0.05,
  NJ = 81,
  NB = 14;
function element(p: Propeller, beta: number, j: number) {
  let induced = 0.05,
    thrust = 0,
    torque = 0;
  for (let iter = 0; iter < 14; iter++) {
    thrust = 0;
    torque = 0;
    for (let i = 0; i < 12; i++) {
      const r = 0.1 + ((i + 0.5) * 0.39) / 12,
        dr = 0.39 / 12;
      const axial = j + induced,
        tangential = 2 * Math.PI * r;
      const phi = Math.atan2(axial, tangential),
        twist = Math.atan((Math.tan((beta * Math.PI) / 180) * 0.375) / r);
      const alpha = twist - phi + (4 * Math.PI) / 180,
        cl = 1.35 * Math.tanh((2 * Math.PI * alpha) / 1.35);
      const cd =
        0.012 +
        0.016 * cl * cl +
        1.1 * Math.max(0, Math.abs(alpha) - 0.22) ** 2;
      const chord = p.chordRatio * (1.15 - (0.45 * r) / 0.5),
        q =
          0.5 *
          (axial * axial + tangential * tangential) *
          chord *
          dr *
          p.blades;
      thrust += q * (cl * Math.cos(phi) - cd * Math.sin(phi));
      torque += q * (cl * Math.sin(phi) + cd * Math.cos(phi)) * r;
    }
    const next =
      (-j + Math.sqrt(j * j + Math.max(0, (2 * thrust) / (Math.PI / 4)))) / 2;
    induced = 0.6 * induced + 0.4 * next;
  }
  return { ct: thrust, cp: torque * 2 * Math.PI };
}
function coefficients(p: Propeller, beta: number, j: number) {
  if (j > 4) return { ct: 0, cp: 0 };
  const key = `${p.blades}/${p.chordRatio}`;
  let table = cache.get(key);
  if (!table) {
    table = [];
    for (let b = 0; b < NB; b++)
      for (let k = 0; k < NJ; k++) table.push(element(p, b * 5, k * STEP));
    cache.set(key, table);
  }
  const x = clamp(j / STEP, 0, NJ - 1.000001),
    y = clamp(beta / 5, 0, NB - 1.000001),
    ix = Math.floor(x),
    iy = Math.floor(y),
    tx = x - ix,
    ty = y - iy;
  const lerp = (k: "ct" | "cp") =>
    (1 - ty) *
      ((1 - tx) * table![iy * NJ + ix][k] + tx * table![iy * NJ + ix + 1][k]) +
    ty *
      ((1 - tx) * table![(iy + 1) * NJ + ix][k] +
        tx * table![(iy + 1) * NJ + ix + 1][k]);
  return { ct: lerp("ct"), cp: lerp("cp") };
}
export function propellerPoint(
  e: Engine,
  at: Atmosphere,
  s: Scenario,
  speed: number,
  requested: number,
  maximum = e.ratedPowerW,
): PropellerPoint {
  const p = propellers.find((p) => p.id === s.propellerId)!;
  const diameter = s.propDiameterM,
    normalizerRPM =
      e.turboNormalizer &&
      at.pressureAltitudeM >= e.turboNormalizer.engagementAltitudeM
        ? e.turboNormalizer.continuousRPM
        : Infinity,
    maxRPM = Math.min(s.engineMaxRPM, normalizerRPM) / s.reductionRatio;
  const evaluate = (rpm: number, pitch: number) => {
    const n = rpm / 60,
      j = speed / (n * diameter),
      c = coefficients(p, pitch, j);
    const absorbed = Math.max(0, c.cp * at.density * n ** 3 * diameter ** 5);
    let thrust = Math.max(0, c.ct * at.density * n * n * diameter ** 4);
    thrust *= (0.91 * s.propEfficiency) / 0.82;
    if (speed > 0) thrust = Math.min(thrust, (0.94 * absorbed) / speed);
    return {
      rpm,
      pitchDeg: pitch,
      powerW: absorbed,
      thrustN: thrust,
      advanceRatio: j,
      efficiency: absorbed > 0 ? (thrust * speed) / absorbed : 0,
      tipMach: Math.hypot(Math.PI * diameter * n, speed) / at.soundSpeed,
    };
  };
  const powerAt = (rpm: number) => {
    if (s.manualPowerW !== null) return requested;
    if (e.maxShaftTorqueNm !== undefined)
      return Math.min(
        requested,
        maximum,
        (e.maxShaftTorqueNm * 2 * Math.PI * rpm * s.reductionRatio) / 60,
      );
    return Math.min(
      requested,
      maximum *
        Math.min(
          1,
          (rpm * s.reductionRatio) /
            (Math.min(e.ratedRPM ?? 2700, normalizerRPM) * 0.95),
        ),
    );
  };
  const fixed = (
    pitch: number,
    state: PropellerPoint["state"],
  ): PropellerPoint => {
    let lo = 100,
      hi = maxRPM;
    if (evaluate(hi, pitch).powerW < powerAt(hi))
      return { ...evaluate(hi, pitch), state: "RPM limit" };
    for (let k = 0; k < 42; k++) {
      const mid = (lo + hi) / 2;
      if (evaluate(mid, pitch).powerW > powerAt(mid)) hi = mid;
      else lo = mid;
    }
    return { ...evaluate((lo + hi) / 2, pitch), state };
  };
  if (s.propControl !== "constant-speed")
    return fixed(
      s.propPitchDeg,
      s.propControl === "variable-pitch" ? "Pitch selected" : "Fixed pitch",
    );
  const rpm = Math.min(s.propRPM, maxRPM),
    target = powerAt(rpm),
    fine = evaluate(rpm, s.propMinPitchDeg),
    coarse = evaluate(rpm, s.propMaxPitchDeg);
  if (target < fine.powerW) return fixed(s.propMinPitchDeg, "Fine stop");
  if (target > coarse.powerW) return fixed(s.propMaxPitchDeg, "Coarse stop");
  let lo = s.propMinPitchDeg,
    hi = s.propMaxPitchDeg;
  for (let k = 0; k < 42; k++) {
    const mid = (lo + hi) / 2;
    if (evaluate(rpm, mid).powerW > target) hi = mid;
    else lo = mid;
  }
  return {
    ...evaluate(rpm, (lo + hi) / 2),
    state: rpm < s.propRPM ? "RPM limit" : "Governing",
  };
}
