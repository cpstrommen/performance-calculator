import type { Atmosphere, AtmosphereInput } from "./types";
import { U } from "./units";

const T0 = 288.15,
  P0 = 101325,
  L = 0.0065,
  R = 287.05287,
  RV = 461.5;
const exponent = U.g / (R * L);
export function isa(altitudeM: number) {
  if (!Number.isFinite(altitudeM) || altitudeM < -2000 || altitudeM > 11000)
    throw new Error("Atmosphere model supports −2,000 to 11,000 metres.");
  const temperatureK = T0 - L * altitudeM;
  const pressurePa = P0 * (temperatureK / T0) ** exponent;
  return { temperatureK, pressurePa, density: pressurePa / (R * temperatureK) };
}
function saturationPa(c: number) {
  return 611.21 * Math.exp(((18.678 - c / 234.5) * c) / (257.14 + c));
}
export function atmosphereAt(
  input: AtmosphereInput,
  altitudeM: number,
): Atmosphere {
  const { fieldElevationM, surfaceTempC, qnhPa, lapseKPerM, dewPointC } = input;
  if (
    ![fieldElevationM, surfaceTempC, qnhPa, lapseKPerM, altitudeM].every(
      Number.isFinite,
    )
  )
    throw new Error("Enter finite weather and altitude values.");
  if (qnhPa < 85000 || qnhPa > 110000)
    throw new Error("Altimeter setting must be between 850 and 1100 hPa.");
  if (
    surfaceTempC < -70 ||
    surfaceTempC > 60 ||
    lapseKPerM < 0 ||
    lapseKPerM > 0.012
  )
    throw new Error("Check the surface temperature or lapse rate.");
  if (
    dewPointC !== null &&
    (!Number.isFinite(dewPointC) || dewPointC > surfaceTempC || dewPointC < -90)
  )
    throw new Error(
      "Dew point must be finite and no warmer than the surface temperature.",
    );
  isa(altitudeM);
  const surfacePressure = (qnhPa * isa(fieldElevationM).pressurePa) / P0;
  const surfaceK = surfaceTempC + 273.15;
  const temperatureK = surfaceK - lapseKPerM * (altitudeM - fieldElevationM);
  if (temperatureK < 180 || temperatureK > 340)
    throw new Error(
      "The entered profile produces a temperature outside the supported range.",
    );
  const pressurePa =
    lapseKPerM === 0
      ? surfacePressure *
        Math.exp((-U.g * (altitudeM - fieldElevationM)) / (R * surfaceK))
      : surfacePressure * (temperatureK / surfaceK) ** (U.g / (R * lapseKPerM));
  // Constant water-vapour mole fraction aloft, capped at saturation. This is a manual-profile approximation.
  const vaporPa =
    dewPointC === null
      ? 0
      : Math.min(
          (saturationPa(dewPointC) / surfacePressure) * pressurePa,
          saturationPa(temperatureK - 273.15),
        );
  const density =
    (pressurePa - vaporPa) / (R * temperatureK) + vaporPa / (RV * temperatureK);
  const pressureAltitudeM =
    (T0 / L) * (1 - (pressurePa / P0) ** (1 / exponent));
  const densityAltitudeM =
    (T0 / L) * (1 - (density / 1.225) ** (1 / (exponent - 1)));
  return {
    pressurePa,
    temperatureK,
    density,
    densityRatio: density / 1.225,
    soundSpeed: Math.sqrt((1.4 * pressurePa) / density),
    pressureAltitudeM,
    densityAltitudeM,
  };
}

// Subsonic pitot impact-pressure conversion, gamma=1.4. CAS is calibrated to ISA sea level.
export function casToTas(casMs: number, at: Atmosphere): number {
  if (!Number.isFinite(casMs) || casMs < 0)
    throw new Error("Calibrated airspeed must be nonnegative.");
  const a0 = Math.sqrt(1.4 * 287.05287 * 288.15);
  const impactPa = 101325 * ((1 + 0.2 * (casMs / a0) ** 2) ** 3.5 - 1);
  return (
    at.soundSpeed *
    Math.sqrt(5 * ((impactPa / at.pressurePa + 1) ** (2 / 7) - 1))
  );
}
export function tasToCas(tasMs: number, at: Atmosphere): number {
  if (!Number.isFinite(tasMs) || tasMs < 0 || tasMs >= at.soundSpeed)
    throw new Error("The airspeed conversion requires a subsonic speed.");
  const impactPa =
    at.pressurePa * ((1 + 0.2 * (tasMs / at.soundSpeed) ** 2) ** 3.5 - 1);
  return (
    Math.sqrt(1.4 * 287.05287 * 288.15) *
    Math.sqrt(5 * ((impactPa / 101325 + 1) ** (2 / 7) - 1))
  );
}
