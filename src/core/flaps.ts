import profiles from "../../data/flaps.json";
import type { Aircraft, Scenario } from "./types";
import { U } from "./units";

interface Position {
  id: string;
  label: string;
  lift: number;
  drag: number;
  vfeKcas?: number;
}
const byId = new Map<
  string,
  {
    positions: Position[];
    source?: string;
    speedSource?: string;
    representative: boolean;
  }
>();
for (const profile of profiles) {
  const up = {
    id: "up",
    label: profile.reflex ? `Reflex · ${profile.reflex}°` : "Up · 0°",
    lift: 1,
    drag: 0,
  };
  const positions: Position[] = [up];
  const travel = profile.positions;
  const full = travel.at(-1);
  const stops = "stallKcas" in profile ? profile.stallKcas : undefined;
  const maxGain = stops ? (stops[0] / stops[1]) ** 2 - 1 : 0.3;
  const start = profile.reflex ?? 0;
  travel.forEach((stop, i) => {
    // Normalize both angle schedules and named detents to the available travel.
    const ratio =
      typeof stop === "number" && typeof full === "number"
        ? (stop - start) / (full - start)
        : (i + 1) / travel.length;
    const name = profile.labels?.[i];
    const text = typeof stop === "number" ? stop + "°" : stop;
    positions.push({
      id: String(stop),
      label: name ? name + " · " + text : text,
      lift: 1 + maxGain * ratio * (2 - ratio),
      drag: 0.06 * ratio ** 2,
      vfeKcas: profile.vfeKcas?.[i],
    });
  });
  for (const id of profile.aircraft) {
    if (byId.has(id)) throw Error("Duplicate flap schedule for " + id);
    byId.set(id, {
      positions,
      source: profile.source,
      speedSource: profile.speedSource,
      representative:
        !profile.source || !!profile.travel || profile.aircraft.length > 1,
    });
  }
}
export function flapProfile(id: string) {
  const p = byId.get(id);
  if (!p) throw Error("Missing flap schedule for " + id);
  return p;
}
export function flapSetting(s: Pick<Scenario, "aircraftId" | "flapPosition">) {
  const { positions } = flapProfile(s.aircraftId);
  return s.flapPosition === "auto"
    ? positions[0]
    : positions.find((p) => p.id === s.flapPosition);
}
export function flapEffects(s: Scenario) {
  const selected = flapSetting(s);
  if (!selected)
    throw Error("Choose a flap position available on this airframe.");
  return { ...selected, clMax: s.cleanCLMax * selected.lift };
}
export function flapLimit(s: Scenario) {
  const speed = flapSetting(s)?.vfeKcas;
  return speed === undefined ? Infinity : speed * U.knot;
}
export function availableFlaps(a: Aircraft) {
  return flapProfile(a.id).positions.length > 1;
}
