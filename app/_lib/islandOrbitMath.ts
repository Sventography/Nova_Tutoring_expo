/**
 * Play model for the island Orbit Lab.
 * Circular orbit, fixed star, angular speed proportional to r^-1.5
 * (Kepler's third law for a circular orbit: period² ∝ r³, so ω ∝ r^-1.5).
 * Radius and speed are clamped so the toy stays readable and not dizzying.
 * This is separate from the Discover lesson in orbitLab.ts, which uses
 * fixed astronomical-unit steps.
 */

export const ORBIT_RADIUS_MIN = 0.7;
export const ORBIT_RADIUS_MAX = 2;
/** Safety clamp. Inside the playable radii, speed is exactly r^-1.5. */
export const ANGULAR_SPEED_MIN = 0.3;
export const ANGULAR_SPEED_MAX = 2.2;
/** A hitch longer than this does not fling the planet around the star. */
export const ORBIT_MAX_STEP_SECONDS = 0.05;

const NEUTRAL_RADIUS = 1;
/** Share of the shorter stage edge used for the closest and farthest orbits. */
export const POINTER_INNER = 0.12;
export const POINTER_OUTER = 0.42;

export type DragHint = "closer" | "farther" | "steady";

export const DRAG_HINTS: Record<DragHint, string> = {
  closer: "Closer = stronger pull, faster orbit",
  farther: "Farther = weaker pull, slower orbit",
  steady: "Drag toward the star or away from it",
};

export function clampRadius(radius: number): number {
  if (!Number.isFinite(radius)) return NEUTRAL_RADIUS;
  return Math.min(ORBIT_RADIUS_MAX, Math.max(ORBIT_RADIUS_MIN, radius));
}

export function angularSpeedForRadius(radius: number): number {
  const r = clampRadius(radius);
  const kepler = Math.pow(r, -1.5);
  return Math.min(ANGULAR_SPEED_MAX, Math.max(ANGULAR_SPEED_MIN, kepler));
}

export type OrbitSample = {
  radius: number;
  angle: number;
  angularSpeed: number;
  x: number;
  y: number;
};

export function orbitPoint(radius: number, angle: number): OrbitSample {
  const r = clampRadius(radius);
  const a = Number.isFinite(angle) ? angle : 0;
  const angularSpeed = angularSpeedForRadius(r);
  return {
    radius: r,
    angle: a,
    angularSpeed,
    x: r * Math.cos(a),
    y: r * Math.sin(a),
  };
}

export function advanceOrbit(
  radius: number,
  angle: number,
  dtSeconds: number
): OrbitSample {
  const angularSpeed = angularSpeedForRadius(radius);
  const dt = Number.isFinite(dtSeconds)
    ? Math.min(ORBIT_MAX_STEP_SECONDS, Math.max(0, dtSeconds))
    : 0;
  const base = Number.isFinite(angle) ? angle : 0;
  return orbitPoint(radius, base + angularSpeed * dt);
}

/**
 * Finger distance from the star sets the orbital radius.
 * The center of the stage is the closest orbit; the outer reach is the farthest.
 */
export function radiusFromPointer(input: {
  x: number;
  y: number;
  width: number;
  height: number;
}): number {
  const { x, y, width, height } = input;
  if (
    ![x, y, width, height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0
  ) {
    return clampRadius(NEUTRAL_RADIUS);
  }

  const dx = x - width / 2;
  const dy = y - height / 2;
  const dist = Math.hypot(dx, dy);
  const reach = Math.min(width, height);
  const minPix = reach * POINTER_INNER;
  const maxPix = reach * POINTER_OUTER;
  const t = (dist - minPix) / (maxPix - minPix);
  const clamped = Math.min(1, Math.max(0, t));
  return ORBIT_RADIUS_MIN + clamped * (ORBIT_RADIUS_MAX - ORBIT_RADIUS_MIN);
}

/** Pixel distance from the star for a play radius. Inverse of radiusFromPointer. */
export function pixelRadiusFor(
  width: number,
  height: number,
  radius: number
): number {
  if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) return 0;
  const reach = Math.min(width, height);
  const minPix = reach * POINTER_INNER;
  const maxPix = reach * POINTER_OUTER;
  const t =
    (clampRadius(radius) - ORBIT_RADIUS_MIN) /
    (ORBIT_RADIUS_MAX - ORBIT_RADIUS_MIN);
  return minPix + t * (maxPix - minPix);
}

export function dragHint(previousRadius: number, nextRadius: number): DragHint {
  const from = clampRadius(previousRadius);
  const to = clampRadius(nextRadius);
  const delta = to - from;
  if (delta > 0.01) return "farther";
  if (delta < -0.01) return "closer";
  return "steady";
}

/** Step used by the Closer / Farther buttons. Stays inside the play range. */
export function stepRadius(radius: number, direction: "closer" | "farther"): number {
  const delta = direction === "closer" ? -0.18 : 0.18;
  return clampRadius(clampRadius(radius) + delta);
}
