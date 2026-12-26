import { useState } from "react";
import { displayUnits } from "../core/displayUnits";
import { U } from "../core/units";
import {
  windTriangle,
  verticalPlan,
  diversion,
  flowProperties,
} from "../core/e6b";
import type { Units } from "../core/types";
import type { AirDataPoint } from "./airdata";
import { NumberField, Metric } from "../components/Fields";
import { fmt, time } from "../components/PerformanceView";

function Triangle({
  v,
}: {
  v: NonNullable<NonNullable<ReturnType<typeof windTriangle>>["vector"]>;
}) {
  const scale =
    145 /
    Math.max(v.ground, Math.abs(v.ground + v.head), 2 * Math.abs(v.cross));
  const x = 110 + v.cross * scale,
    y = 175 - (v.ground + v.head) * scale;
  const g = 175 - v.ground * scale;
  return (
    <svg
      viewBox="0 0 220 225"
      role="img"
      aria-label="Wind triangle with course pointing up"
    >
      <defs>
        <marker
          id="wind-arrow"
          markerWidth="5"
          markerHeight="5"
          refX="4"
          refY="2.5"
          orient="auto"
        >
          <path d="M0 0L5 2.5 0 5Z" fill="context-stroke" />
        </marker>
      </defs>
      <g strokeWidth="2" markerEnd="url(#wind-arrow)">
        <line x1="110" y1="175" x2="110" y2={g} stroke="var(--climb-line)" />
        <line x1="110" y1="175" x2={x} y2={y} stroke="var(--accent)" />
        <line x1={x} y1={y} x2="110" y2={g} stroke="var(--arrival-line)" />
      </g>
      <g fontSize="12" textAnchor="middle">
        <text x="110" y="15" fill="var(--muted)">
          Course up
        </text>
        <text x="42" y="214" fill="var(--accent)">
          Air
        </text>
        <text x="110" y="214" fill="var(--arrival-line)">
          Wind
        </text>
        <text x="178" y="214" fill="var(--climb-line)">
          Ground
        </text>
      </g>
    </svg>
  );
}

export function E6B({
  units,
  point,
}: {
  units: Units;
  point: AirDataPoint | null;
}) {
  const u = displayUnits(units);
  const [v, set] = useState({
    course: 90,
    tas: 120 * U.knot,
    from: 40,
    wind: 20 * U.knot,
    runway: 30,
    start: 8000 * U.ft,
    end: 1500 * U.ft,
    ground: 130 * U.knot,
    rate: (500 * U.ft) / 60,
    leg: 30 * U.nm,
    out: 120 * U.knot,
    back: 100 * U.knot,
    onward: 120 * U.knot,
    distance: 350 * U.nm,
    fuel: 40 * U.gal,
    flow: (10 * U.gal) / 3600,
    reserve: 45 * 60,
    length: 1,
  });
  const wind = windTriangle(v.course, v.tas, v.from, v.wind, v.runway);
  const path = verticalPlan(v.start, v.end, v.ground, v.leg, v.rate);
  const fuel = diversion(
    v.distance,
    v.out,
    v.back,
    v.onward,
    v.fuel,
    v.flow,
    v.reserve,
  );
  const flow =
    point &&
    flowProperties(
      point.ktas * U.knot,
      point.density,
      point.sat + 273.15,
      v.length,
    );
  const field = (
    name: keyof typeof v,
    title: string,
    factor = 1,
    unit = "°",
  ) => (
    <NumberField
      label={title}
      value={v[name] / factor}
      unit={unit}
      onChange={(n) => set({ ...v, [name]: n * factor })}
    />
  );
  const metric = (label: string, value: number, unit: string, digits = 1) => (
    <Metric label={label} value={fmt(value, digits)} unit={unit} />
  );
  const speed = (name: keyof typeof v, label: string) =>
    field(name, label, u.speed, u.speedName);
  const distance = (name: keyof typeof v, label: string) =>
    field(name, label, u.distance, u.distanceName);
  return (
    <div className="e6b">
      <h2>Advanced E6B</h2>
      <details className="card">
        <summary>Wind & Navigation</summary>
        <p className="muted">
          True bearings in degrees. Enter the direction the wind comes from.
        </p>
        <div className="e6b-fields">
          {field("course", "Desired course")}
          {speed("tas", "True airspeed")}
          {field("from", "Wind from")}
          {speed("wind", "Wind speed")}
          {field("runway", "Runway heading")}
        </div>
        {point && (
          <button
            className="button small"
            onClick={() => set({ ...v, tas: point.ktas * U.knot })}
          >
            Use Air-Data TAS
          </button>
        )}
        {!wind ? (
          <div className="notice">Check bearings, airspeed and wind.</div>
        ) : (
          <div className="wind-result">
            <div>
              {wind.vector ? (
                <div className="inline-metrics">
                  {metric("True Heading", wind.vector.heading, "°")}
                  {metric("Correction", wind.vector.correction, "°")}
                  {metric(
                    "Groundspeed",
                    wind.vector.ground / u.speed,
                    u.speedName,
                  )}
                </div>
              ) : (
                <div className="notice">
                  This wind prevents forward progress on the desired track.
                </div>
              )}
              <div className="inline-metrics">
                {metric(
                  wind.runway.head < 0 ? "Runway Tailwind" : "Runway Headwind",
                  Math.abs(wind.runway.head) / u.speed,
                  u.speedName,
                )}
                {metric(
                  "Crosswind" +
                    (Math.abs(wind.runway.cross) < 1e-7
                      ? ""
                      : wind.runway.cross > 0
                        ? " from Right"
                        : " from Left"),
                  Math.abs(wind.runway.cross) / u.speed,
                  u.speedName,
                )}
              </div>
            </div>
            {wind.vector && <Triangle v={wind.vector} />}
          </div>
        )}
      </details>
      <details className="card">
        <summary>Vertical Planning</summary>
        <div className="e6b-fields">
          {field("start", "Initial altitude", u.altitude, u.altitudeName)}
          {field("end", "Target altitude", u.altitude, u.altitudeName)}
          {speed("ground", "Groundspeed")}
          {distance("leg", "Available distance")}
          {field("rate", "Vertical speed", u.climb, u.climbName)}
        </div>
        {wind?.vector && (
          <button
            className="button small"
            onClick={() => set({ ...v, ground: wind.vector!.ground })}
          >
            Use Wind Triangle Groundspeed
          </button>
        )}
        {path ? (
          <>
            <p className="muted">Required over the available distance</p>
            <div className="inline-metrics">
              {metric(
                v.end > v.start ? "Climb Rate" : "Descent Rate",
                path.requiredRate / u.climb,
                u.climbName,
              )}
              {metric("Path Angle", path.angle, "°", 2)}
              {metric("Gradient", path.gradient * 100, "%")}
              {metric(
                "Height Change",
                (path.gradient * u.distance) / u.altitude,
                u.altitudeName + "/" + u.distanceName,
              )}
            </div>
            <p className="muted">At the entered vertical speed</p>
            <div className="inline-metrics">
              {metric(
                v.end > v.start
                  ? "Start Climb Before Target"
                  : "Top of Descent Before Target",
                path.startDistance / u.distance,
                u.distanceName,
              )}
              {metric("Time", path.time / 60, "min")}
              {metric(
                "Distance Margin",
                (v.leg - path.startDistance) / u.distance,
                u.distanceName,
              )}
            </div>
          </>
        ) : (
          <div className="notice">
            Enter both altitudes and positive speeds and distance.
          </div>
        )}
      </details>
      <details className="card">
        <summary>Fuel & Diversion</summary>
        <p className="muted">
          Use groundspeeds and a constant fuel flow. Distances are measured from
          departure along the route.
        </p>
        <div className="e6b-fields">
          {distance("distance", "Route distance")}
          {speed("out", "Outbound")}
          {speed("back", "Return")}
          {speed("onward", "Continue after diversion")}
          {field("fuel", "Usable fuel", u.volume, u.volumeName)}
          {field("flow", "Fuel flow", u.flow, u.flowName)}
          {field("reserve", "Time reserve", 60, "min")}
        </div>
        {fuel ? (
          <>
            <div className="inline-metrics">
              {fuel.endurance >= 0 && (
                <>
                  <Metric
                    label="Endurance after Reserve"
                    value={time(fuel.endurance)}
                  />
                  {metric("Range", fuel.range / u.distance, u.distanceName)}
                  {metric(
                    "Point of No Return",
                    fuel.returnLimit / u.distance,
                    u.distanceName,
                  )}
                </>
              )}
              {metric(
                "Equal Time Point",
                fuel.equalDistance / u.distance,
                u.distanceName,
              )}
              {metric("Time to Either End", fuel.equalTime / 60, "min")}
              {metric(
                fuel.arrivalFuel < 0 ? "Fuel Shortfall" : "Arrival Fuel",
                Math.abs(fuel.arrivalFuel) / u.volume,
                u.volumeName,
              )}
            </div>
            {!fuel.meetsReserve && (
              <div className="notice">
                Insufficient fuel for the route and selected reserve.
              </div>
            )}
          </>
        ) : (
          <div className="notice">
            Check fuel, reserve, route distance and speeds.
          </div>
        )}
      </details>
      <details className="card">
        <summary>Atmosphere & Flow</summary>
        {point && flow ? (
          <>
            <p className="muted">
              Uses the solved air-data point above. Total pressure and
              temperature are ideal freestream stagnation values.
            </p>
            <div className="e6b-fields">
              {field("length", "Reference length", u.altitude, u.altitudeName)}
            </div>
            <div className="inline-metrics">
              {metric("Equivalent Airspeed", flow.eas / u.speed, u.speedName)}
              {metric(
                "Dynamic Pressure",
                flow.dynamicPressure / u.pressure,
                u.pressureName,
                3,
              )}
              {metric(
                "Total Pressure",
                (point.pressurePa * (1 + 0.2 * point.mach ** 2) ** 3.5) /
                  u.pressure,
                u.pressureName,
                3,
              )}
              {metric(
                "Total Temperature",
                ((point.sat + 273.15) * (1 + 0.2 * point.mach ** 2) - 273.15) *
                  u.temperatureScale +
                  u.temperatureOffset,
                u.temperatureName,
              )}
              {metric("Reynolds Number", flow.reynolds / 1e6, "million", 3)}
            </div>
          </>
        ) : (
          <p className="muted">
            Solve a flight condition above to display flow properties.
          </p>
        )}
      </details>
    </div>
  );
}
