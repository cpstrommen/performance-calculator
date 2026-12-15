import { displayUnits } from "../core/displayUnits";
import type { Units } from "../core/types";
import { U } from "../core/units";
import { fluxUnit } from "./airdata";
import type { AirDataKey } from "./airdata";

export function toolUnits(units: Units) {
  const u = displayUnits(units);
  const fluxScale = units === "metric" ? fluxUnit : 144;
  const fluxName = units === "metric" ? "kg/(m²·s)" : "lb/(ft²·s)";
  const speed = U.knot / u.speed,
    height = U.ft / u.altitude;
  const scale = (key: AirDataKey) => {
    switch (key) {
      case "massFlux":
        return fluxScale;
      case "kcas":
      case "ktas":
        return speed;
      case "pressureAltitude":
      case "densityAltitude":
        return height;
      case "tat":
      case "sat":
        return u.temperatureScale;
      default:
        return 1;
    }
  };
  const offset = (key: AirDataKey) =>
    key === "sat" || key === "tat" ? u.temperatureOffset : 0;
  return {
    ...u,
    height,
    speedFactor: speed,
    length: U.nm / u.distance,
    fluxScale,
    fluxName,
    convert: (key: AirDataKey, n: number) => n * scale(key) + offset(key),
    canonical: (key: AirDataKey, n: number) => (n - offset(key)) / scale(key),
    field: (f: { key: AirDataKey; label: string; unit: string }) => {
      switch (f.key) {
        case "massFlux":
          return { ...f, unit: fluxName };
        case "kcas":
        case "ktas":
          return {
            ...f,
            label: units === "aviation" ? f.label : f.label.slice(1),
            unit: u.speedName,
          };
        case "pressureAltitude":
        case "densityAltitude":
          return { ...f, unit: u.altitudeName };
        case "sat":
        case "tat":
          return { ...f, unit: u.temperatureName };
        default:
          return f;
      }
    },
  };
}
