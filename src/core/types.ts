export type Units = "aviation" | "imperial" | "metric";
export type Objective =
  "selected" | "controls" | "optimized" | "range" | "endurance" | "fast";
export type Mixture = "economy" | "power" | "rich";
export interface Source {
  title: string;
  url: string;
  publisher: string;
  kind: string;
  note: string;
  checked_on: string;
}
export interface ResearchRow {
  id: string;
  section: string;
  subject: string;
  point: string;
  value: string;
  sources: string[];
  locator: string;
  status: string;
  note: string;
}
export interface WeatherLayer {
  altitudeM: number;
  temperatureC: number;
  windMs: number;
}
export interface AtmosphereInput {
  layers?: WeatherLayer[];
  fieldElevationM: number;
  surfaceTempC: number;
  qnhPa: number;
  lapseKPerM: number;
  dewPointC: number | null;
}
export interface Atmosphere {
  pressurePa: number;
  temperatureK: number;
  density: number;
  densityRatio: number;
  soundSpeed: number;
  pressureAltitudeM: number;
  densityAltitudeM: number;
}
export interface CGVertex {
  massKg: number;
  forwardM: number;
  aftM: number;
}
export interface Station {
  id: string;
  name: string;
  armM: number;
  minArmM?: number;
  maxArmM?: number;
  maxKg?: number;
}
export interface CruiseReference {
  altitudeM: number;
  massKg: number;
  powerFraction: number;
  tasMs: number;
  source: string;
  locator: string;
}
export interface Aircraft {
  id: string;
  name: string;
  family: string;
  description: string;
  engineId: string;
  engineCount?: 1 | 2;
  propeller: string;
  defaultPropellerId: string;
  nominalSpeeds?: Record<
    string,
    { speedMs: number; basis: string; sources: string[]; samples: number }
  >;
  wingAreaM2: number;
  spanM: number;
  maxMassKg: number;
  exampleEmptyMassKg: number;
  fuelCapacityM3: number;
  fuelBasis: "usable" | "capacity";
  fuelArmM: number;
  stations: Station[];
  cgEnvelope: CGVertex[];
  datum: string;
  reference: CruiseReference | null;
  cd0Default?: number;
  loadingBasis?: "published" | "chord-reference";
  climbReference?: {
    altitudeM: number;
    massKg: number;
    rateMs: number;
    source: string;
    locator: string;
  };
  cleanStallCASMs?: number;
  cleanStallEASMs?: number;
  vne?: { speedMs: number; basis: "CAS" | "TAS"; source: string };
  gearMomentKgM: number;
  retractableGear?: boolean;
  sources: string[];
  notes: string[];
}
export interface Engine {
  id: string;
  name: string;
  ratedPowerW: number;
  kind: "na" | "turbo" | "turboprop" | "jet";
  dryMassKg?: number;
  criticalAltitudeM?: number;
  category: string;
  defaultBSFC: number;
  fuelDensityKgM3: number;
  flatRatingAltitudeM?: number;
  lapseExponent?: number;
  fuelIdleFraction?: number;
  fuelReference?: { powerW: number; flowM3s: number };
  preferredPropellerId?: string;
  defaultPropRPM?: number;
  defaultPowerFraction?: number;
  maxShaftTorqueNm?: number;
  automaticFuelControl?: boolean;
  turboNormalizer?: {
    engagementAltitudeM: number;
    upperBandAltitudeM: number;
    ceilingM: number;
    lowBandMAPInHg: number;
    highBandMAPInHg: number;
    referenceMAPInHg: number;
    continuousRPM: number;
  };
  ratedRPM?: number;
  reductionRatio?: number;
  sources: string[];
  notes: string;
}
export interface AppliedSwap {
  engineId: string;
  propellerId: string;
  propDiameterM: number;
  originalMassKg: number;
  originalCGM: number;
  // Null retains automatic sizing when reopening this installation.
  removedMassKg: number | null;
  removedArmM: number | null;
  newMassKg: number | null;
  newArmM: number | null;
  mountOffsetM: number | null;
}
export interface Scenario {
  appliedSwap: AppliedSwap | null;
  aircraftId: string;
  engineId: string;
  atmosphere: AtmosphereInput;
  altitudeM: number;
  emptyMassKg: number;
  emptyCGM: number;
  stationMasses: Record<string, number>;
  stationArms: Record<string, number>;
  fuelM3: number;
  fuelDensityKgM3: number;
  reserveSeconds: number;
  powerFraction: number;
  objective: Objective;
  manifoldPressurePa: number;
  ratedManifoldPa: number;
  mixture: Mixture;
  bsfcLbHpHr: number;
  propEfficiency: number;
  propellerId: string;
  propControl: PropControl;
  propDiameterM: number;
  propRPM: number;
  propPitchDeg: number;
  propMinPitchDeg: number;
  propMaxPitchDeg: number;
  engineMaxRPM: number;
  reductionRatio: number;
  climbPowerFactor: number;
  oswald: number;
  cleanCLMax: number;
  cd0Override: number | null;
  windMs: number;
  missionDistanceM: number;
  climbSpeedEASMs: number;
  manualPowerW: number | null;
  manualFuelM3s: number | null;
  flapPosition: string;
  gearDown: boolean;
  gearDragDelta: number;
  bankDeg: number;
  taxiFuelM3: number;
  destinationElevationM: number;
  autoClimbSpeed: boolean;
  autoDescentSpeed: boolean;
  autoDescentFuel: boolean;
  descentSpeedMs: number;
  descentRateMs: number;
  descentFuelM3s: number;
}
export interface LoadingPoint {
  massKg: number;
  momentKgM: number;
  cgM: number;
  forwardM: number;
  aftM: number;
  inCG: boolean;
  withinWeight: boolean;
  stationIssues: string[];
}
export interface AeroModel {
  cd0: number;
  inducedK: number;
  clMax: number;
  aspectRatio: number;
  method: string;
}
export interface FlightPoint {
  speedMs: number;
  easMs: number;
  powerW: number;
  fuelM3s: number;
  specificRange: number;
  enduranceSeconds: number;
  rangeM: number;
  stillAirRangeM: number;
  cruiseFuelM3: number;
  reserveFuelM3: number;
  climbMs: number;
  fraction: number;
  requestedFraction: number;
  aboveVne: boolean;
  aboveVfe: boolean;
  propeller: PropellerPoint;
}

export type PropControl =
  "fixed" | "ground-adjustable" | "constant-speed" | "variable-pitch";
export interface Propeller {
  id: string;
  name: string;
  blades: number;
  diameterM: number;
  control: PropControl;
  pitchDeg: number;
  chordRatio: number;
  engines: string[];
  aircraft: string[];
  sources: string[];
}
export interface PropellerPoint {
  rpm: number;
  pitchDeg: number;
  efficiency: number;
  thrustN: number;
  powerW: number;
  advanceRatio: number;
  tipMach: number;
  state:
    | "Optimized"
    | "Governing"
    | "Fixed pitch"
    | "Pitch selected"
    | "Fine stop"
    | "Coarse stop"
    | "RPM limit";
}
