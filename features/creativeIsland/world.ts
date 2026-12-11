/** Pure navigation for the opt-in creative Island draft. No learner data or rewards. */
export type DistrictId = "music" | "painting" | "writing" | "science";
export type WorldDestination = "home" | DistrictId;
export type WorldPoint = { x: number; z: number };
export type WorldStick = { x: number; y: number };

export const WORLD_GROUND = 1.02;
export const WORLD_SPEED = 3.6;
export const PLAYER_RADIUS = 0.3;
export const BRIDGE_HALF_WIDTH = 1.3;
export const HOME_POINT: WorldPoint = { x: 0, z: 4.8 };
export const WORLD_PADS: ReadonlyArray<{
  id: WorldDestination; x: number; z: number; radius: number;
}> = [
  { id: "home", x: 0, z: 0, radius: 8.8 },
  { id: "music", x: -20, z: 0, radius: 6.4 },
  { id: "painting", x: 20, z: 0, radius: 6.4 },
  { id: "writing", x: 0, z: -20, radius: 6.4 },
  { id: "science", x: 0, z: 20, radius: 6.4 },
];

export const LANDMARKS: ReadonlyArray<{
  id: DistrictId; x: number; z: number; radius: number;
}> = [
  { id: "music", x: -20, z: -1, radius: 1.55 },
  { id: "painting", x: 20, z: -1, radius: 1.55 },
  { id: "writing", x: 0, z: -21, radius: 2.15 },
  { id: "science", x: 0, z: 19, radius: 1.8 },
];

export const WORLD_BRIDGES = WORLD_PADS.filter((pad) => pad.id !== "home")
  .map((pad) => ({ from: { x: 0, z: 0 }, to: { x: pad.x, z: pad.z } }));

function finitePoint(point: WorldPoint): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.z);
}

function distanceToSegment(point: WorldPoint, start: WorldPoint, end: WorldPoint): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq > 0 ? Math.max(0, Math.min(1,
    ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSq,
  )) : 0;
  return Math.hypot(point.x - start.x - dx * t, point.z - start.z - dz * t);
}

export function hasGround(point: WorldPoint): boolean {
  if (!finitePoint(point)) return false;
  return WORLD_PADS.some((pad) =>
    Math.hypot(point.x - pad.x, point.z - pad.z) <= pad.radius - PLAYER_RADIUS,
  ) || WORLD_BRIDGES.some((bridge) =>
    distanceToSegment(point, bridge.from, bridge.to) <= BRIDGE_HALF_WIDTH - PLAYER_RADIUS,
  );
}

export function isWalkable(point: WorldPoint): boolean {
  if (!hasGround(point)) return false;
  // The central fountain and landmark bases have simple round footprints.
  if (Math.hypot(point.x, point.z) < 2.3) return false;
  return LANDMARKS.every((landmark) =>
    Math.hypot(point.x - landmark.x, point.z - landmark.z) >= landmark.radius + PLAYER_RADIUS,
  );
}

export function destinationPosition(destination: WorldDestination): WorldPoint {
  if (destination === "home") return { ...HOME_POINT };
  const pad = WORLD_PADS.find((entry) => entry.id === destination);
  return pad ? { x: pad.x, z: pad.z + 3.4 } : { ...HOME_POINT };
}

/** Camera-relative input: for a camera looking north, right is +X and up is -Z. */
export function stickVector(stick: WorldStick, forward: WorldPoint = { x: 0, z: -1 }): WorldPoint {
  if (![stick.x, stick.y, forward.x, forward.z].every(Number.isFinite)) return { x: 0, z: 0 };
  const inputLength = Math.hypot(stick.x, stick.y);
  const forwardLength = Math.hypot(forward.x, forward.z);
  if (inputLength < 0.12 || forwardLength < 1e-6) return { x: 0, z: 0 };
  const fx = forward.x / forwardLength;
  const fz = forward.z / forwardLength;
  const scale = inputLength > 1 ? 1 / inputLength : 1;
  // forward × up yields screen-right; up × forward would reverse left/right.
  return {
    x: (-fz * stick.x + fx * stick.y) * scale,
    z: (fx * stick.x + fz * stick.y) * scale,
  };
}

export function moveWalker(
  position: WorldPoint,
  stick: WorldStick,
  elapsed: number,
  forward: WorldPoint = { x: 0, z: -1 },
): WorldPoint {
  let point = isWalkable(position) ? { ...position } : { ...HOME_POINT };
  if (!Number.isFinite(elapsed) || elapsed <= 0) return point;
  const vector = stickVector(stick, forward);
  const duration = Math.min(0.05, elapsed);
  const dx = vector.x * WORLD_SPEED * duration;
  const dz = vector.z * WORLD_SPEED * duration;
  // Short steps make bridge edges and small obstacles stable, even after a hitch.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
  for (let step = 0; step < steps; step += 1) {
    const next = { x: point.x + dx / steps, z: point.z + dz / steps };
    if (isWalkable(next)) point = next;
    else {
      const alongX = { x: next.x, z: point.z };
      const alongZ = { x: point.x, z: next.z };
      if (isWalkable(alongX)) point = alongX;
      else if (isWalkable(alongZ)) point = alongZ;
    }
  }
  return point;
}

export function nearbyLandmark(position: WorldPoint): DistrictId | null {
  if (!finitePoint(position)) return null;
  let best: DistrictId | null = null;
  let distance = 5.25;
  for (const landmark of LANDMARKS) {
    const candidate = Math.hypot(position.x - landmark.x, position.z - landmark.z);
    if (candidate < distance) {
      best = landmark.id;
      distance = candidate;
    }
  }
  return best;
}

/** Footprint intersects the camera-to-player sightline, but is not beyond either end. */
export function obscuresWalker(camera: WorldPoint, walker: WorldPoint, landmark: WorldPoint, radius: number): boolean {
  if (![camera, walker, landmark].every(finitePoint) || !Number.isFinite(radius) || radius <= 0) return false;
  const dx = camera.x - walker.x;
  const dz = camera.z - walker.z;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq < 1e-6) return false;
  const t = ((landmark.x - walker.x) * dx + (landmark.z - walker.z) * dz) / lengthSq;
  if (t <= 0 || t >= 1) return false;
  return Math.hypot(landmark.x - walker.x - t * dx, landmark.z - walker.z - t * dz) < radius;
}
