const rad = Math.PI / 180;
const valid = (...values: number[]) => values.every(Number.isFinite);
const positive = (...values: number[]) =>
  valid(...values) && values.every((v) => v > 0);
export function windTriangle(
  course: number,
  tas: number,
  from: number,
  wind: number,
  runway: number,
) {
  if (
    !valid(course, tas, from, wind, runway) ||
    tas <= 0 ||
    wind < 0 ||
    [course, from, runway].some((v) => v < 0 || v > 360)
  )
    return null;
  const components = (track: number) => ({
    head: wind * Math.cos((from - track) * rad),
    cross: wind * Math.sin((from - track) * rad),
  });
  const { head, cross } = components(course);
  const correction = Math.asin(cross / tas) / rad;
  const ground = Math.sqrt(tas * tas - cross * cross) - head;
  return {
    runway: components(runway),
    vector:
      ground > 1e-8
        ? {
            ground,
            correction,
            heading: (course + correction + 360) % 360,
            head,
            cross,
          }
        : null,
  };
}
export function verticalPlan(
  start: number,
  end: number,
  speed: number,
  distance: number,
  rate: number,
) {
  if (!valid(start, end) || !positive(speed, distance, rate)) return null;
  const change = Math.abs(end - start);
  const gradient = change / distance;
  return {
    gradient,
    angle: Math.atan(gradient) / rad,
    requiredRate: speed * gradient,
    time: change / rate,
    startDistance: (change * speed) / rate,
  };
}
export function diversion(
  distance: number,
  outbound: number,
  back: number,
  onward: number,
  fuel: number,
  flow: number,
  reserve: number,
) {
  if (
    !positive(distance, outbound, back, onward, flow) ||
    !valid(fuel, reserve) ||
    fuel < 0 ||
    reserve < 0
  )
    return null;
  const endurance = fuel / flow - reserve;
  const equalDistance = (distance * back) / (back + onward);
  const returnLimit = endurance / (1 / outbound + 1 / back);
  return {
    endurance,
    range: outbound * endurance,
    returnLimit,
    equalDistance,
    equalTime: equalDistance / back,
    arrivalFuel: fuel - (flow * distance) / outbound,
    meetsReserve: distance / outbound <= endurance,
  };
}
export function flowProperties(
  speed: number,
  density: number,
  temperatureK: number,
  length: number,
) {
  const viscosity =
    (1.716e-5 * (temperatureK / 273.15) ** 1.5 * (273.15 + 110.4)) /
    (temperatureK + 110.4);
  return {
    eas: speed * Math.sqrt(density / 1.225),
    dynamicPressure: 0.5 * density * speed ** 2,
    reynolds: positive(length) ? (density * speed * length) / viscosity : NaN,
  };
}
