// Exact unit definitions. The calculation core uses metres, kg, seconds, kelvin, Pa and watts.
export const U = {
  ft: 0.3048,
  inch: 0.0254,
  lb: 0.45359237,
  gal: 0.003785411784,
  nm: 1852,
  mile: 1609.344,
  knot: 1852 / 3600,
  mph: 1609.344 / 3600,
  hp: 745.6998715822702,
  inHg: 3386.389,
  g: 9.80665,
} as const;
export const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));
export function interpolate(
  points: readonly [number, number][],
  x: number,
): number {
  if (!points.length || !Number.isFinite(x))
    throw new Error("Interpolation needs finite inputs.");
  if (x < points[0][0] || x > points[points.length - 1][0])
    throw new Error("Outside the supported interpolation range.");
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1],
      [x1, y1] = points[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return points[0][1];
}

// Exclude extreme exponents before unit conversion, moment products and chart scaling.
// Physical bounds are checked separately by each calculation.
export const safeNumericInput = (n: number) =>
  Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER;
