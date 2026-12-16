import { airDataAt, airDataFields } from "./airdata";
import type { AirDataPoint } from "./airdata";
import { defaultCalculatorState } from "./airdata";
import type { CalculatorState } from "./airdata";
import {
  defaultEnvelopeAircraft,
  envelopeAircraft,
  settingsForAircraft,
  validateEnvelope,
} from "./envelope";
import type { EnvelopeSettings } from "./envelope";
import { testLayers } from "./testConditions";
import { defaultIcingSettings, validateIcing } from "./icing";
import type { IcingSettings } from "./icing";

export const TOOL_STORAGE = "aerfec.flight-tools.v1";
const sessionVersion = 4;
export const standardWindowIds = [
  "c-continuous",
  "c-intermittent",
  "o-drizzle",
  "o-rain",
  "d-crystal",
  "c-takeoff",
];
export interface ToolSession {
  settings: EnvelopeSettings;
  icing: IcingSettings;
  calculator: CalculatorState;
  calculatorPoint: AirDataPoint | null;
  visibleIcing: string[];
}
function defaults(): ToolSession {
  return {
    settings: settingsForAircraft(defaultEnvelopeAircraft),
    icing: { ...defaultIcingSettings },
    calculator: {
      ...defaultCalculatorState,
      values: { ...defaultCalculatorState.values },
    },
    calculatorPoint: null,
    visibleIcing: [...standardWindowIds],
  };
}
export function readToolSession(): ToolSession {
  const result = defaults();
  try {
    const raw = localStorage.getItem(TOOL_STORAGE);
    if (!raw) return result;
    const saved = JSON.parse(raw);
    if (!saved || ![1, 2, 3, sessionVersion].includes(saved.version))
      return result;
    const settings = {
      ...result.settings,
      ...saved.settings,
    } as EnvelopeSettings;
    if (
      !validateEnvelope(settings).length &&
      envelopeAircraft.some((a) => a.id === settings.aircraftId) &&
      ["showClimb", "showArrival", "showCruise", "showClean"].every(
        (k) => typeof settings[k as keyof EnvelopeSettings] === "boolean",
      )
    )
      result.settings = settings;
    const icing = { ...result.icing, ...saved.icing } as IcingSettings;
    if (
      !validateIcing(icing).length &&
      (icing.sldMvd === "small" || icing.sldMvd === "large") &&
      typeof icing.includeExtension === "boolean" &&
      typeof icing.probeOverride === "boolean"
    )
      result.icing = icing;
    const candidate = saved.calculator;
    if (
      candidate &&
      typeof candidate.assumeIsa === "boolean" &&
      Number.isFinite(candidate.recovery) &&
      candidate.recovery > 0 &&
      candidate.recovery <= 1 &&
      candidate.values &&
      typeof candidate.values === "object"
    ) {
      result.calculator = {
        assumeIsa: candidate.assumeIsa,
        inputUnits: Object.fromEntries(
          airDataFields.map(({ key }) => [
            key,
            ["aviation", "imperial", "metric"].includes(
              candidate.inputUnits?.[key],
            )
              ? candidate.inputUnits[key]
              : "aviation",
          ]),
        ),
        recovery: candidate.recovery,
        values: Object.fromEntries(
          airDataFields
            .filter(
              (f) =>
                typeof candidate.values[f.key] === "string" &&
                candidate.values[f.key].length <= 64,
            )
            .map((f) => [f.key, candidate.values[f.key]]),
        ),
      };
    }
    // Adopt the new layer defaults once, keeping older aircraft and probe inputs.
    if (saved.version < 3)
      result.icing.includeExtension = defaultIcingSettings.includeExtension;
    else if (Array.isArray(saved.visibleIcing))
      result.visibleIcing = saved.visibleIcing.filter(
        (id: unknown) =>
          typeof id === "string" &&
          !(saved.version === 3 && id === "engine-ice") &&
          (standardWindowIds.includes(id) ||
            testLayers.some((layer) => layer.id === id)),
      );
    // Version 1 stored Aviation flux inputs per square inch.
    const { values, inputUnits } = result.calculator;
    if (
      saved.version === 1 &&
      values.massFlux?.trim() &&
      (inputUnits?.massFlux ?? "aviation") === "aviation"
    )
      values.massFlux = String(Number(values.massFlux) * 144);
    const point = saved.calculatorPoint;
    if (point)
      try {
        result.calculatorPoint = airDataAt(
          point.mach,
          point.pressureAltitude,
          point.sat,
          point.recovery,
        );
      } catch {
        /* Discard an invalid saved marker. */
      }
  } catch {
    /* Tools remain usable if local storage is unavailable or invalid. */
  }
  return result;
}
export function saveToolSession(session: ToolSession) {
  if (
    validateEnvelope(session.settings).length ||
    validateIcing(session.icing).length
  )
    return;
  if (
    !Number.isFinite(session.calculator.recovery) ||
    session.calculator.recovery <= 0 ||
    session.calculator.recovery > 1
  )
    return;
  try {
    const p = session.calculatorPoint;
    localStorage.setItem(
      TOOL_STORAGE,
      JSON.stringify({
        ...session,
        version: sessionVersion,
        calculatorPoint: p
          ? {
              mach: p.mach,
              pressureAltitude: p.pressureAltitude,
              sat: p.sat,
              recovery: p.recovery,
            }
          : null,
      }),
    );
  } catch {
    /* Tools remain usable if local storage is unavailable or full. */
  }
}
