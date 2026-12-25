import models from "../../data/models.json";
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
  optimize = false,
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
  if (optimize && s.propControl !== "fixed" && requested > 0) {
    // The blade map is piecewise linear in pitch. Invert each feasible
    // power interval, then compare thrust at equal delivered shaft power.
    let best: PropellerPoint | undefined;
    const sample = (rpm: number) => {
      if (rpm < 300 || rpm > maxRPM || powerAt(rpm) < requested - 1e-6) return;
      const n = rpm / 60,
        j = speed / (n * diameter);
      const cp = requested / (at.density * n ** 3 * diameter ** 5);
      let left = s.propMinPitchDeg,
        lo = coefficients(p, left, j).cp;
      while (left < s.propMaxPitchDeg) {
        const right = Math.min(
          s.propMaxPitchDeg,
          (Math.floor(left / 5) + 1) * 5,
        );
        const hi = coefficients(p, right, j).cp;
        if (lo <= cp && cp <= hi && hi > lo) {
          const result = evaluate(
            rpm,
            left + ((right - left) * (cp - lo)) / (hi - lo),
          );
          if (!best || result.thrustN > best.thrustN)
            best = { ...result, state: "Optimized" };
        }
        left = right;
        lo = hi;
      }
    };
    const minimum = Math.max(
      300,
      e.maxShaftTorqueNm !== undefined
        ? (requested * 60) /
            (2 * Math.PI * e.maxShaftTorqueNm * s.reductionRatio)
        : ((requested / maximum) *
            Math.min(e.ratedRPM ?? 2700, normalizerRPM) *
            0.95) /
            s.reductionRatio,
    );
    const step = (maxRPM - minimum) / 12;
    if (step >= 0) {
      sample(Math.min(s.propRPM, maxRPM));
      for (let i = 0; i <= 12; i++)
        sample(i === 12 ? maxRPM : minimum + i * step);
      for (let width = step / 2; best && width > 0.5; width /= 2) {
        const center: number = best.rpm;
        sample(center - width);
        sample(center + width);
      }
    }
    if (best) return best;
    // If the requested power cannot be absorbed, solve at the governing
    // stops and report the resulting limitation via the regular model.
  }
  if (
    s.propControl !== "constant-speed" &&
    !(optimize && s.propControl !== "fixed")
  )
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
