/**
 * Walking on the current Nova island.
 *
 * The home pad is the main grass disk. Shore pads and bridges are filled in
 * by islandBridges.ts for the districts on screen. This module is pure:
 * no React, no rendering, no learner data.
 */
import { NOVA_MAIN_BUILD_RADIUS } from "./islandBuilderBounds";

export type WalkPoint = { x: number; z: number };
export type WalkStick = { x: number; y: number };
export type WalkPose = WalkPoint & { yaw: number };

export type WalkPad = {
  id: string;
  x: number;
  z: number;
  radius: number;
};

/** A walkable corridor. Empty in phase 1; the next phase fills this in. */
export type WalkBridge = {
  id: string;
  from: WalkPoint;
  to: WalkPoint;
  halfWidth: number;
};

/** Round solid. Radius is the object's own footprint, before the walker. */
export type WalkBlocker = {
  id: string;
  x: number;
  z: number;
  radius: number;
};

/** Long solid, used for the raised connectors on the home island. */
export type WalkCapsule = {
  id: string;
  from: WalkPoint;
  to: WalkPoint;
  radius: number;
};

export type WalkWorld = {
  pads: readonly WalkPad[];
  bridges: readonly WalkBridge[];
  blockers: readonly WalkBlocker[];
  solids: readonly WalkCapsule[];
};

export type WalkMode = "off" | "enter" | "walk" | "exit";
export type FrameActivity = "ambient" | "walk" | "idle";

/**
 * Shared by the joystick, the frame driver, and the walk camera.
 * The stick is written here and read in the render loop. Nothing in the
 * per-frame path calls setState.
 */
export type IslandWalkControl = {
  mode: WalkMode;
  x: number;
  z: number;
  yaw: number;
  blend: number;
  moving: boolean;
  stickX: number;
  stickY: number;
  claimed: boolean;
  /** False while the tab is blurred or the app is in the background. */
  inputEnabled: boolean;
  /** The next frame should ignore the clock gap left by an idle park. */
  dropDelta: boolean;
  ownsCamera: boolean;
  snap: number;
  activity: FrameActivity;
};

export const PLAYER_RADIUS = 0.34;
/** Top of the home-island grass cylinder (center y 0.15, height 1.08). */
export const WALK_GROUND_Y = 0.69;
export const EYE_HEIGHT = 1.42;
export const EYE_BACK = 0.06;
export const LOOK_AHEAD = 5.5;
export const LOOK_DROP = 0.72;
export const WALK_SPEED = 6.2;
export const TURN_SPEED = 2.65;
export const STICK_DEADZONE = 0.16;
export const MAX_SUBSTEP = 0.09;
/**
 * Length of one integration slice. A slow frame is split into slices of this
 * size so collision stays stable. The slices add up to the real elapsed time,
 * so a frame slower than 20 FPS does not shorten the step.
 */
export const MAX_FRAME_SECONDS = 0.05;
/**
 * Longest step the rig will walk in one frame. A parked idle loop reports the
 * whole pause as the next clock delta; this stops that gap from becoming a jump.
 * Ordinary slow frames (down to about 4 FPS) still use their real duration.
 */
export const MAX_WALK_DELTA = 0.25;
/** Android walk paints stay under the GPU limit. iOS stays in the same band so a warm phone does not run uncapped. */
export const ANDROID_WALK_FPS = 45;
export const IOS_WALK_FPS = 30;
export const ENTER_BLEND_SECONDS = 0.7;
export const EXIT_BLEND_SECONDS = 0.85;

/** Start just inside the Star Toss target, facing the guides and library. */
export const WALK_START: WalkPoint = { x: 1.98, z: 3.17 };

/**
 * Daily quest pavilion. Matches the DailyQuestStation group at local
 * (4.15, 0.55) on the island. Radius is the solid footprint before the walker.
 */
export const DAILY_QUEST_STATION_SCALE = 1.42;
export const DAILY_QUEST_STATION_BLOCKER: WalkBlocker = {
  id: "daily_quest_station",
  x: 4.15,
  z: 0.55,
  radius: 1 * DAILY_QUEST_STATION_SCALE,
};

export function walkPaintIntervalMs(platform: string): number {
  if (platform === "android") return 1000 / ANDROID_WALK_FPS;
  if (platform === "ios") return 1000 / IOS_WALK_FPS;
  return 0;
}

/** Cap one frame, and drop the idle gap down to a single slice when the loop just woke. */
export function walkFrameDelta(clockDelta: number, resumeFromIdle = false): number {
  const elapsed = Number.isFinite(clockDelta) ? Math.max(0, clockDelta) : 0;
  const capped = Math.min(MAX_WALK_DELTA, elapsed);
  if (!resumeFromIdle) return capped;
  return Math.min(capped, MAX_FRAME_SECONDS);
}

export const HOME_PAD: WalkPad = {
  id: "home",
  x: 0,
  z: 0,
  radius: NOVA_MAIN_BUILD_RADIUS,
};

/**
 * Visual footprints of the landmark meshes, in island-local units.
 * Outer realms include the raised pad so the walker stays on the main lawn
 * until a later phase adds a walkable bridge onto them.
 */
export const LANDMARK_FOOTPRINTS: Readonly<Record<string, number>> = {
  study_grove: 1.05,
  starlight_garden: 0.9,
  nova_library: 1.32,
  whisperwind_mill: 1.05,
  learning_falls: 0.95,
  moonwell: 1.22,
  sky_observatory: 1.2,
  companion_habitat: 1.15,
  castle_reach: 2.35,
  starport_dock: 2.3,
  crystal_wilds: 2.2,
  moon_temple: 2.3,
};

/**
 * Raised connectors between the lawn and the expansion pads. They are
 * solids for now. A later phase can replace each one with a WalkBridge.
 */
export const EXPANSION_CONNECTORS: readonly (WalkCapsule & {
  landmarkId: string;
})[] = [
  {
    id: "castle_reach_connector",
    landmarkId: "castle_reach",
    from: { x: -9.05, z: -0.88 },
    to: { x: -5.05, z: -0.72 },
    radius: 0.72,
  },
  {
    id: "starport_dock_connector",
    landmarkId: "starport_dock",
    from: { x: 4.9, z: 1.12 },
    to: { x: 8.9, z: 1.22 },
    radius: 0.68,
  },
  {
    id: "crystal_wilds_connector",
    landmarkId: "crystal_wilds",
    from: { x: 1.02, z: -8.95 },
    to: { x: 1.08, z: -4.85 },
    radius: 0.7,
  },
  {
    id: "moon_temple_connector",
    landmarkId: "moon_temple",
    from: { x: -0.74, z: 4.75 },
    to: { x: -0.7, z: 8.7 },
    radius: 0.72,
  },
];

export function createIslandWalkControl(): IslandWalkControl {
  return {
    mode: "off",
    x: WALK_START.x,
    z: WALK_START.z,
    yaw: yawToward(WALK_START, { x: 0, z: 0 }),
    blend: 0,
    moving: false,
    stickX: 0,
    stickY: 0,
    claimed: false,
    inputEnabled: true,
    dropDelta: false,
    ownsCamera: false,
    snap: 0,
    activity: "ambient",
  };
}

export function clearWalkStick(control: IslandWalkControl) {
  control.stickX = 0;
  control.stickY = 0;
  control.claimed = false;
}

export function frameActivity(input: {
  ownsCamera: boolean;
  mode: WalkMode;
  moving: boolean;
}): FrameActivity {
  if (!input.ownsCamera || input.mode === "off") return "ambient";
  if (input.mode === "enter" || input.mode === "exit" || input.moving) {
    return "walk";
  }
  return "idle";
}

export function noteWalkActivity(control: IslandWalkControl) {
  control.activity = frameActivity({
    ownsCamera: control.ownsCamera,
    mode: control.mode,
    moving:
      control.moving ||
      control.mode === "enter" ||
      control.mode === "exit",
  });
}

/** Dev-client overlay only. Release builds keep this off even if the env is set. */
export function isIslandWalkFpsEnabled(
  dev: boolean,
  envValue: string | undefined
): boolean {
  if (!dev) return false;
  const value = (envValue ?? "").trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

export const ISLAND_WALK_FPS_ENABLED = isIslandWalkFpsEnabled(
  typeof __DEV__ !== "undefined" && __DEV__,
  process.env.EXPO_PUBLIC_ISLAND_WALK_FPS
);

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
}

export function yawToward(from: WalkPoint, to: WalkPoint): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  if (!Number.isFinite(dx) || !Number.isFinite(dz)) return 0;
  if (dx * dx + dz * dz < 1e-8) return 0;
  // yaw 0 looks down local -Z. Positive yaw turns toward -X.
  return Math.atan2(-dx, -dz);
}

const forwardScratch: WalkPoint = { x: 0, z: -1 };

/** yaw 0 looks down local -Z, matching a Three.js object before it yaws. */
export function forwardFromYaw(yaw: number): WalkPoint {
  if (!Number.isFinite(yaw)) {
    forwardScratch.x = 0;
    forwardScratch.z = -1;
    return forwardScratch;
  }
  forwardScratch.x = -Math.sin(yaw);
  forwardScratch.z = -Math.cos(yaw);
  return forwardScratch;
}

export function eyePose(pose: WalkPose): {
  x: number;
  y: number;
  z: number;
  lookX: number;
  lookY: number;
  lookZ: number;
} {
  const forward = forwardFromYaw(pose.yaw);
  const eyeY = WALK_GROUND_Y + EYE_HEIGHT;
  return {
    x: pose.x - forward.x * EYE_BACK,
    y: eyeY,
    z: pose.z - forward.z * EYE_BACK,
    lookX: pose.x + forward.x * LOOK_AHEAD,
    lookY: eyeY - LOOK_DROP,
    lookZ: pose.z + forward.z * LOOK_AHEAD,
  };
}

/**
 * Same spherical pose the island orbit rig applies. Exit-walk blends to this
 * so handing the camera back does not jump.
 */
export function orbitCameraPosition(
  target: { x: number; y: number; z: number },
  azimuth: number,
  polar: number,
  distance: number
): { x: number; y: number; z: number } {
  const safeDistance = Number.isFinite(distance) ? distance : 0;
  const safeAzimuth = Number.isFinite(azimuth) ? azimuth : 0;
  const safePolar = Number.isFinite(polar) ? polar : 0;
  const sinPolar = Math.sin(safePolar);
  return {
    x: target.x + safeDistance * sinPolar * Math.sin(safeAzimuth),
    y: target.y + safeDistance * Math.cos(safePolar),
    z: target.z + safeDistance * sinPolar * Math.cos(safeAzimuth),
  };
}

export function smoothstep(value: number): number {
  const t = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  return t * t * (3 - 2 * t);
}

export function makeWalkWorld(
  blockers: readonly WalkBlocker[] = [],
  solids: readonly WalkCapsule[] = [],
  bridges: readonly WalkBridge[] = [],
  pads: readonly WalkPad[] = [HOME_PAD]
): WalkWorld {
  return { pads, bridges, blockers, solids };
}

export function obstaclesForLandmarks(
  landmarks: readonly { id: string; x: number; z: number; scale?: number }[]
): { blockers: WalkBlocker[]; solids: WalkCapsule[] } {
  const present = new Set<string>();
  const blockers: WalkBlocker[] = [];
  for (const landmark of landmarks) {
    const footprint = LANDMARK_FOOTPRINTS[landmark.id];
    if (!footprint) continue;
    if (!Number.isFinite(landmark.x) || !Number.isFinite(landmark.z)) continue;
    const scale =
      Number.isFinite(landmark.scale) && (landmark.scale as number) > 0
        ? (landmark.scale as number)
        : 1;
    present.add(landmark.id);
    blockers.push({
      id: landmark.id,
      x: landmark.x,
      z: landmark.z,
      radius: footprint * scale,
    });
  }
  const solids = EXPANSION_CONNECTORS.filter((connector) =>
    present.has(connector.landmarkId)
  ).map(({ landmarkId: _landmarkId, ...capsule }) => capsule);
  return { blockers, solids };
}

function finitePoint(point: WalkPoint): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.z);
}

export function distanceToSegment(
  point: WalkPoint,
  start: WalkPoint,
  end: WalkPoint
): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSq = dx * dx + dz * dz;
  const t =
    lengthSq > 0
      ? Math.max(
          0,
          Math.min(
            1,
            ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSq
          )
        )
      : 0;
  return Math.hypot(point.x - start.x - dx * t, point.z - start.z - dz * t);
}

export function hasGround(point: WalkPoint, world: WalkWorld): boolean {
  if (!finitePoint(point)) return false;
  const pads = world.pads;
  for (let index = 0; index < pads.length; index += 1) {
    const pad = pads[index];
    if (!Number.isFinite(pad.radius) || pad.radius <= PLAYER_RADIUS) continue;
    const dx = point.x - pad.x;
    const dz = point.z - pad.z;
    const limit = pad.radius - PLAYER_RADIUS;
    if (dx * dx + dz * dz <= limit * limit) return true;
  }
  const bridges = world.bridges;
  for (let index = 0; index < bridges.length; index += 1) {
    const bridge = bridges[index];
    const limit = bridge.halfWidth - PLAYER_RADIUS;
    if (!Number.isFinite(limit) || limit <= 0) continue;
    if (distanceToSegment(point, bridge.from, bridge.to) <= limit) return true;
  }
  return false;
}

/** Reused by the slide and the substep probe. Never returned to callers. */
const probe = { x: 0, z: 0 };

/**
 * Rotate the push off the wall in 6° steps, alternating sides.
 * Both sides open at the same angle means a head-on hit, so stay put.
 * Writes into `out` and does not allocate.
 */
function slideAlongEdge(
  px: number,
  pz: number,
  vx: number,
  vz: number,
  world: WalkWorld,
  out: WalkPoint
): boolean {
  const length = Math.hypot(vx, vz);
  if (length < 1e-8) return false;
  const ux = vx / length;
  const uz = vz / length;
  for (let turn = 1; turn <= 14; turn += 1) {
    const angle = (turn * 6 * Math.PI) / 180;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const move = length * c;
    const leftX = px + (ux * c - uz * s) * move;
    const leftZ = pz + (ux * s + uz * c) * move;
    probe.x = leftX;
    probe.z = leftZ;
    const leftOpen = isWalkable(probe, world);
    const rightX = px + (ux * c + uz * s) * move;
    const rightZ = pz + (-ux * s + uz * c) * move;
    probe.x = rightX;
    probe.z = rightZ;
    const rightOpen = isWalkable(probe, world);
    if (leftOpen && rightOpen) return false;
    if (leftOpen) {
      out.x = leftX;
      out.z = leftZ;
      return true;
    }
    if (rightOpen) {
      out.x = rightX;
      out.z = rightZ;
      return true;
    }
  }
  return false;
}

function hitsBlocker(point: WalkPoint, world: WalkWorld): boolean {
  for (const blocker of world.blockers) {
    if (!Number.isFinite(blocker.radius) || blocker.radius <= 0) continue;
    const reach = blocker.radius + PLAYER_RADIUS;
    const dx = point.x - blocker.x;
    const dz = point.z - blocker.z;
    if (dx * dx + dz * dz < reach * reach) return true;
  }
  for (const solid of world.solids) {
    if (!Number.isFinite(solid.radius) || solid.radius <= 0) continue;
    if (distanceToSegment(point, solid.from, solid.to) < solid.radius + PLAYER_RADIUS) {
      return true;
    }
  }
  return false;
}

export function isWalkable(point: WalkPoint, world: WalkWorld): boolean {
  return hasGround(point, world) && !hitsBlocker(point, world);
}

const LANE_RESCUE_STEP = 0.45;

/** First walkable sample from `from` toward a target, including a long shore lane. */
function firstWalkableToward(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  world: WalkWorld
): WalkPoint | null {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const span = Math.hypot(dx, dz);
  if (span < 1e-6) return null;
  const steps = Math.ceil(span / LANE_RESCUE_STEP);
  let bestX = 0;
  let bestZ = 0;
  let best = Infinity;
  for (let index = 1; index <= steps; index += 1) {
    const t = index / steps;
    probe.x = fromX + dx * t;
    probe.z = fromZ + dz * t;
    if (!isWalkable(probe, world)) continue;
    const distance = Math.hypot(probe.x - fromX, probe.z - fromZ);
    if (distance < best) {
      best = distance;
      bestX = probe.x;
      bestZ = probe.z;
    }
    break;
  }
  if (best === Infinity) return null;
  return { x: bestX, z: bestZ };
}

export function nearestWalkable(
  point: WalkPoint,
  world: WalkWorld
): WalkPoint | null {
  if (finitePoint(point) && isWalkable(point, world)) {
    return { x: point.x, z: point.z };
  }
  const origin = finitePoint(point) ? point : WALK_START;
  let bestX = 0;
  let bestZ = 0;
  let best = Infinity;
  const pads = world.pads;
  for (let index = 0; index < pads.length; index += 1) {
    const pad = pads[index];
    const found = firstWalkableToward(origin.x, origin.z, pad.x, pad.z, world);
    if (!found) continue;
    const distance = Math.hypot(found.x - origin.x, found.z - origin.z);
    if (distance < best) {
      best = distance;
      bestX = found.x;
      bestZ = found.z;
    }
  }
  for (let radius = 0.35; radius <= 10; radius += 0.35) {
    if (radius >= best) break;
    const samples = Math.max(12, Math.ceil((2 * Math.PI * radius) / 0.35));
    for (let index = 0; index < samples; index += 1) {
      const angle = (index / samples) * Math.PI * 2;
      probe.x = origin.x + Math.cos(angle) * radius;
      probe.z = origin.z + Math.sin(angle) * radius;
      if (!isWalkable(probe, world)) continue;
      best = radius;
      bestX = probe.x;
      bestZ = probe.z;
      break;
    }
  }
  if (best < Infinity) return { x: bestX, z: bestZ };
  if (isWalkable(WALK_START, world)) return { x: WALK_START.x, z: WALK_START.z };
  return null;
}

let spawnWorld: WalkWorld | null = null;
let spawnSpot: WalkPoint | null = null;
let spawnKnown = false;

function findFreeWalkSpot(world: WalkWorld): WalkPoint | null {
  const nearStart = nearestWalkable(WALK_START, world);
  if (nearStart) return nearStart;
  for (const pad of world.pads) {
    if (!Number.isFinite(pad.radius) || pad.radius <= PLAYER_RADIUS) continue;
    const limit = pad.radius - PLAYER_RADIUS;
    for (let radius = 0; radius <= limit + 1e-6; radius += 0.5) {
      const samples = radius < 1e-6 ? 1 : Math.max(12, Math.ceil((2 * Math.PI * radius) / 0.5));
      for (let index = 0; index < samples; index += 1) {
        const angle = (index / samples) * Math.PI * 2;
        const candidate = {
          x: pad.x + Math.cos(angle) * radius,
          z: pad.z + Math.sin(angle) * radius,
        };
        if (isWalkable(candidate, world)) return candidate;
      }
    }
  }
  return null;
}

/**
 * A walkable cell on a pad. The full scan runs once per world object.
 * A miss is remembered too, so a sealed island does not rescan every frame.
 */
export function freeWalkSpot(world: WalkWorld): WalkPoint | null {
  if (spawnKnown && spawnWorld === world) return spawnSpot;
  spawnWorld = world;
  spawnSpot = findFreeWalkSpot(world);
  spawnKnown = true;
  return spawnSpot;
}

function worldHasNoFloor(world: WalkWorld): boolean {
  return spawnKnown && spawnWorld === world && spawnSpot === null;
}

/**
 * Right on the stick turns. Up walks forward along the current facing.
 * Turning in place counts as motion so the camera keeps rendering.
 */
function moveSlice(
  point: WalkPoint,
  yaw: number,
  throttle: number,
  dt: number,
  world: WalkWorld
): WalkPoint {
  const distance = throttle * WALK_SPEED * dt;
  if (distance === 0) return point;
  const forward = forwardFromYaw(yaw);
  const dx = forward.x * distance;
  const dz = forward.z * distance;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MAX_SUBSTEP));
  const stepX = dx / steps;
  const stepZ = dz / steps;
  let x = point.x;
  let z = point.z;
  for (let step = 0; step < steps; step += 1) {
    const nextX = x + stepX;
    const nextZ = z + stepZ;
    probe.x = nextX;
    probe.z = nextZ;
    if (isWalkable(probe, world)) {
      x = nextX;
      z = nextZ;
      continue;
    }
    probe.x = nextX;
    probe.z = z;
    if (isWalkable(probe, world)) {
      x = nextX;
      continue;
    }
    probe.x = x;
    probe.z = nextZ;
    if (isWalkable(probe, world)) {
      z = nextZ;
      continue;
    }
    if (slideAlongEdge(x, z, stepX, stepZ, world, probe)) {
      x = probe.x;
      z = probe.z;
    }
  }
  point.x = x;
  point.z = z;
  return point;
}

const stickPoint: WalkPoint = { x: 0, z: 0 };
const stickPose: WalkPose = { x: 0, z: 0, yaw: 0 };
const stickStep: { pose: WalkPose; moving: boolean } = { pose: stickPose, moving: false };

function finishStick(x: number, z: number, yaw: number, moving: boolean) {
  stickPose.x = x;
  stickPose.z = z;
  stickPose.yaw = yaw;
  stickStep.moving = moving;
  return stickStep;
}

export function stickResponse(value: number) {
  const axis = clampUnit(value);
  if (Math.abs(axis) <= STICK_DEADZONE) return 0;
  // Ease in from zero at the dead zone without lowering full travel speed.
  const t = (Math.abs(axis) - STICK_DEADZONE) / (1 - STICK_DEADZONE);
  return Math.sign(axis) * t * (0.4 + 0.6 * t);
}

export function applyStick(
  pose: WalkPose,
  stick: WalkStick,
  elapsed: number,
  world: WalkWorld
): { pose: WalkPose; moving: boolean } {
  const duration = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
  let yaw = Number.isFinite(pose.yaw) ? pose.yaw : 0;
  stickPoint.x = Number.isFinite(pose.x) ? pose.x : WALK_START.x;
  stickPoint.z = Number.isFinite(pose.z) ? pose.z : WALK_START.z;
  if (!isWalkable(stickPoint, world)) {
    if (worldHasNoFloor(world)) {
      return finishStick(stickPoint.x, stickPoint.z, yaw, false);
    }
    const rescued = nearestWalkable(stickPoint, world) ?? freeWalkSpot(world);
    if (!rescued) return finishStick(stickPoint.x, stickPoint.z, yaw, false);
    stickPoint.x = rescued.x;
    stickPoint.z = rescued.z;
  }

  const turn = stickResponse(stick.x);
  const throttle = stickResponse(stick.y);
  if (duration === 0 || (turn === 0 && throttle === 0)) {
    return finishStick(stickPoint.x, stickPoint.z, yaw, false);
  }

  // Slice a slow frame instead of throwing away the time past 50 ms.
  let remaining = duration;
  while (remaining > 1e-8) {
    const dt = Math.min(MAX_FRAME_SECONDS, remaining);
    remaining -= dt;
    yaw -= turn * TURN_SPEED * dt;
    moveSlice(stickPoint, yaw, throttle, dt, world);
  }

  return finishStick(stickPoint.x, stickPoint.z, yaw, true);
}
