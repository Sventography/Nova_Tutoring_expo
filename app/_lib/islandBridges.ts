/**
 * Walkable bridges from the main island to the district shore on screen.
 *
 * The shore group lives in world space. Walking happens in the rotated
 * island group's local space. Decks are world-space so the planks meet the
 * shore meshes; pads and bridges are the same centerline after the yaw.
 *
 * A district can be marked locked. This phase never sets that from progress.
 * A locked plot is left out, and it breaks the chain so a later plot is not
 * reached by walking across it. No learner data and no rendering.
 */
import {
  DISTRICT_GRASS_TOP,
  DISTRICT_SHORE_X,
  DISTRICT_SLOT_SPACING,
  DISTRICT_GRASS_RADIUS,
  stageAt,
} from "../../features/adaptiveIsland/districts";
import {
  PLAYER_RADIUS,
  WALK_GROUND_Y,
  distanceToSegment,
  type WalkBlocker,
  type WalkBridge,
  type WalkPad,
  type WalkPoint,
} from "./islandWalk";

export {
  DISTRICT_GRASS_RADIUS,
  DISTRICT_GRASS_TOP,
  DISTRICT_SHORE_X,
  DISTRICT_SLOT_SPACING,
};

/** Y rotation of the island group. Walk coordinates are that group's local space. */
export const ISLAND_GROUP_YAW = -0.08;

/** Collision and visible deck share this half-width so the boards are the path. */
export const BRIDGE_HALF_WIDTH = 1.15;

/**
 * Collision starts on the grass, well inside the disk, so the disk, the
 * bridge, and the first pad overlap instead of meeting at a single edge.
 */
export const BRIDGE_INNER_RADIUS = 20;

/** Visible planks begin on the grass skirt (disk radius 30) and run over the water. */
export const DECK_START_RADIUS = 28.6;

/** Boards overlap each shore pad so they meet the grass instead of stopping short. */
export const DECK_PAD_OVERLAP = 0.4;

export const PLANK_SPACING = 0.52;
export const POST_SPACING = 2.4;

/** Raise the shore so its grass top matches the main-island walk height. */
export const SHORE_LIFT = WALK_GROUND_Y - DISTRICT_GRASS_TOP;

/**
 * Grass entrance of the bridge. A decoration sitting here, even the default
 * 0.8 radius, can close the lane. Placement and collision both stay off it.
 */
export const BRIDGE_MOUTH_RADIUS = 28;

/**
 * Deck corridor checked for unexpected meshes. The island group's yaw of -0.08
 * grows the grass cylinder's world box to about x = +/-32.3, so the corridor
 * starts past that box. The island base is also skipped by name.
 */
export const DECK_CLEARANCE_MIN_X = 33;

const SHORE_FEATURES: readonly { x: number; z: number; radius: number; minStage: number; id: string }[] = [
  // Trunk sits at local (-1.14, -0.32) in DistrictShore's landscape.
  { id: "tree", x: -1.15, z: -0.32, radius: 0.22, minStage: 1 },
  { id: "resident", x: -0.15, z: 0.95, radius: 0.26, minStage: 1 },
  { id: "exhibit", x: 0.55, z: 1.0, radius: 0.36, minStage: 1 },
  { id: "house", x: 0.95, z: -0.85, radius: 0.34, minStage: 2 },
  { id: "wing", x: 0.15, z: -1.2, radius: 0.32, minStage: 3 },
  { id: "tower", x: 0.45, z: -1.15, radius: 0.3, minStage: 4 },
];

const PLANK_THICKNESS = 0.09;
const RAIL_HEIGHT = 0.34;
const RAIL_THICKNESS = 0.08;
const RAIL_GAP = 0.02;
const POST_HEIGHT = 0.5;
const POST_THICKNESS = 0.12;

export type ShoreDistrictRef = {
  id: string;
  /**
   * Phase 3 sets this. Locked plots are omitted and they break the chain,
   * so a farther plot is not reached by crossing the locked one.
   */
  locked?: boolean;
};

export type ShoreDeck = {
  id: string;
  from: WalkPoint;
  to: WalkPoint;
  halfWidth: number;
};

export type ShoreWalkLayout = {
  pads: WalkPad[];
  bridges: WalkBridge[];
  decks: ShoreDeck[];
  blockers: WalkBlocker[];
};

export type BridgeInstance = {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
};

export type ShoreOverviewPose = {
  targetX: number;
  targetY: number;
  targetZ: number;
  azimuth: number;
  polar: number;
  distance: number;
  far: number;
  fogNear: number;
  fogFar: number;
};

export function islandLocalToWorld(
  point: WalkPoint,
  yaw = ISLAND_GROUP_YAW
): WalkPoint {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return {
    x: point.x * c + point.z * s,
    z: -point.x * s + point.z * c,
  };
}

export function worldToIslandLocal(
  point: WalkPoint,
  yaw = ISLAND_GROUP_YAW
): WalkPoint {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return {
    x: point.x * c - point.z * s,
    z: point.x * s + point.z * c,
  };
}

/** World position of plot `index` inside the shore group. Matches DistrictShore. */
export function districtWorldPoint(index: number): WalkPoint {
  return {
    x: DISTRICT_SHORE_X + (index - 1) * DISTRICT_SLOT_SPACING,
    z: 0,
  };
}

function shoreRay(): WalkPoint {
  const dir = worldToIslandLocal({ x: 1, z: 0 });
  const span = Math.hypot(dir.x, dir.z) || 1;
  return { x: dir.x / span, z: dir.z / span };
}

/** Grass mouth of the bridge, in island-local space. */
export function approachLane(): WalkBridge {
  const ray = shoreRay();
  return {
    id: "approach-lane",
    from: { x: ray.x * 24, z: ray.z * 24 },
    to: { x: ray.x * 31.2, z: ray.z * 31.2 },
    halfWidth: BRIDGE_HALF_WIDTH,
  };
}

const APPROACH_LANE = approachLane();

/** New placements slide off the mouth only while a district shore is on screen. */
let approachShiftEnabled = false;

export function setApproachLaneShift(enabled: boolean): void {
  approachShiftEnabled = enabled;
}

/**
 * True when a round footprint leaves no passable gap on the lane.
 * A default decoration (radius 0.8) on the centerline does this.
 */
export function closesBridgeLane(
  x: number,
  z: number,
  radius: number,
  lanes: readonly WalkBridge[] = [APPROACH_LANE]
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || radius <= 0) {
    return false;
  }
  const reach = radius + PLAYER_RADIUS;
  for (let index = 0; index < lanes.length; index += 1) {
    const lane = lanes[index];
    const limit = lane.halfWidth - PLAYER_RADIUS;
    if (!Number.isFinite(limit) || limit <= 0) continue;
    const dist = distanceToSegment({ x, z }, lane.from, lane.to);
    if (dist + limit <= reach + 0.05) return true;
  }
  return false;
}

/** Slide a build point sideways off the mouth so the lane stays open. */
export function placementOffApproachLane(
  x: number,
  z: number,
  radius: number
): WalkPoint {
  if (!approachShiftEnabled) return { x, z };
  if (!closesBridgeLane(x, z, radius, [APPROACH_LANE])) return { x, z };
  const dx = APPROACH_LANE.to.x - APPROACH_LANE.from.x;
  const dz = APPROACH_LANE.to.z - APPROACH_LANE.from.z;
  const span = Math.hypot(dx, dz) || 1;
  let nx = -dz / span;
  let nz = dx / span;
  const vx = x - APPROACH_LANE.from.x;
  const vz = z - APPROACH_LANE.from.z;
  if (vx * nx + vz * nz < 0) {
    nx = -nx;
    nz = -nz;
  }
  const dist = distanceToSegment({ x, z }, APPROACH_LANE.from, APPROACH_LANE.to);
  const reach = radius + PLAYER_RADIUS;
  const limit = APPROACH_LANE.halfWidth - PLAYER_RADIUS;
  const push = Math.max(0.15, reach - limit + 0.12 - dist);
  return { x: x + nx * push, z: z + nz * push };
}

export function blockersOutsideLanes<T extends WalkBlocker>(
  blockers: readonly T[],
  lanes: readonly WalkBridge[]
): T[] {
  const kept: T[] = [];
  for (let index = 0; index < blockers.length; index += 1) {
    const blocker = blockers[index];
    if (closesBridgeLane(blocker.x, blocker.z, blocker.radius, lanes)) continue;
    kept.push(blocker);
  }
  return kept;
}

function deckLength(deck: ShoreDeck): number {
  return Math.hypot(deck.to.x - deck.from.x, deck.to.z - deck.from.z);
}

export function shoreWalkLayout(
  districts: readonly ShoreDistrictRef[],
  level = 1
): ShoreWalkLayout {
  const pads: WalkPad[] = [];
  const bridges: WalkBridge[] = [];
  const decks: ShoreDeck[] = [];
  const blockers: WalkBlocker[] = [];
  const stage = stageAt(Number.isFinite(level) ? level : 1);
  let chainOpen = true;
  let previous: { id: string; local: WalkPoint; world: WalkPoint } | null = null;

  districts.forEach((district, index) => {
    if (!chainOpen || district.locked || !district.id) {
      chainOpen = false;
      return;
    }
    const world = districtWorldPoint(index);
    const local = worldToIslandLocal(world);
    if (!Number.isFinite(local.x) || !Number.isFinite(local.z)) {
      chainOpen = false;
      return;
    }
    pads.push({
      id: `shore:${district.id}`,
      x: local.x,
      z: local.z,
      radius: DISTRICT_GRASS_RADIUS,
    });

    if (!previous) {
      const span = Math.hypot(local.x, local.z);
      const scale = span > 1e-6 ? BRIDGE_INNER_RADIUS / span : 0;
      const ux = span > 1e-6 ? local.x / span : 1;
      const uz = span > 1e-6 ? local.z / span : 0;
      const entry = Math.max(BRIDGE_INNER_RADIUS + 1, span - DISTRICT_GRASS_RADIUS + 0.55);
      bridges.push({
        id: `bridge:home:${district.id}`,
        from: { x: local.x * scale, z: local.z * scale },
        to: { x: ux * entry, z: uz * entry },
        halfWidth: BRIDGE_HALF_WIDTH,
      });
      const deckEnd = world.x - DISTRICT_GRASS_RADIUS + DECK_PAD_OVERLAP;
      if (deckEnd > DECK_START_RADIUS) {
        decks.push({
          id: `deck:home:${district.id}`,
          from: { x: DECK_START_RADIUS, z: 0 },
          to: { x: deckEnd, z: 0 },
          halfWidth: BRIDGE_HALF_WIDTH,
        });
      }
    } else {
      const dx = local.x - previous.local.x;
      const dz = local.z - previous.local.z;
      const span = Math.hypot(dx, dz) || 1;
      const ux = dx / span;
      const uz = dz / span;
      const inset = DISTRICT_GRASS_RADIUS - 0.55;
      bridges.push({
        id: `bridge:${previous.id}:${district.id}`,
        from: {
          x: previous.local.x + ux * inset,
          z: previous.local.z + uz * inset,
        },
        to: {
          x: local.x - ux * inset,
          z: local.z - uz * inset,
        },
        halfWidth: BRIDGE_HALF_WIDTH,
      });
      const deckFrom = previous.world.x + DISTRICT_GRASS_RADIUS - DECK_PAD_OVERLAP;
      const deckTo = world.x - DISTRICT_GRASS_RADIUS + DECK_PAD_OVERLAP;
      if (deckTo > deckFrom) {
        decks.push({
          id: `deck:${previous.id}:${district.id}`,
          from: { x: deckFrom, z: 0 },
          to: { x: deckTo, z: 0 },
          halfWidth: BRIDGE_HALF_WIDTH,
        });
      }
    }
    for (let feature = 0; feature < SHORE_FEATURES.length; feature += 1) {
      const part = SHORE_FEATURES[feature];
      if (part.minStage > stage) continue;
      const placed = worldToIslandLocal({
        x: world.x + part.x,
        z: world.z + part.z,
      });
      blockers.push({
        id: `shore:${district.id}:${part.id}`,
        x: placed.x,
        z: placed.z,
        radius: part.radius,
      });
    }
    previous = { id: district.id, local, world };
  });

  return { pads, bridges, decks, blockers };
}

export function bridgePieceCounts(decks: readonly ShoreDeck[]): {
  planks: number;
  posts: number;
  rails: number;
} {
  let planks = 0;
  let posts = 0;
  for (const deck of decks) {
    const length = deckLength(deck);
    planks += Math.max(1, Math.round(length / PLANK_SPACING));
    posts += (Math.max(1, Math.floor(length / POST_SPACING)) + 1) * 2;
  }
  return { planks, posts, rails: decks.length * 2 };
}

/**
 * Shore-local boxes. Planks fill the collision width. Rails and posts sit
 * just outside it so the eye-level camera, which rides the player, misses them.
 */
export function bridgeInstances(decks: readonly ShoreDeck[]): {
  planks: BridgeInstance[];
  hardware: BridgeInstance[];
} {
  const planks: BridgeInstance[] = [];
  const hardware: BridgeInstance[] = [];
  const plankY = DISTRICT_GRASS_TOP - PLANK_THICKNESS / 2;
  const railY = DISTRICT_GRASS_TOP + RAIL_HEIGHT / 2;
  const postY = DISTRICT_GRASS_TOP + POST_HEIGHT / 2;
  const railCenter = BRIDGE_HALF_WIDTH + RAIL_GAP + RAIL_THICKNESS / 2;

  for (const deck of decks) {
    const length = deckLength(deck);
    if (length < 1e-4) continue;
    const fromX = deck.from.x - DISTRICT_SHORE_X;
    const toX = deck.to.x - DISTRICT_SHORE_X;
    const z = deck.from.z;
    const count = Math.max(1, Math.round(length / PLANK_SPACING));
    const step = (toX - fromX) / count;
    const board = Math.min(Math.abs(step) * 0.9, Math.abs(step));
    for (let index = 0; index < count; index += 1) {
      planks.push({
        x: fromX + step * (index + 0.5),
        y: plankY,
        z,
        sx: Math.abs(board),
        sy: PLANK_THICKNESS,
        sz: deck.halfWidth * 2,
      });
    }
    hardware.push(
      {
        x: (fromX + toX) / 2,
        y: railY,
        z: z + railCenter,
        sx: length,
        sy: RAIL_HEIGHT,
        sz: RAIL_THICKNESS,
      },
      {
        x: (fromX + toX) / 2,
        y: railY,
        z: z - railCenter,
        sx: length,
        sy: RAIL_HEIGHT,
        sz: RAIL_THICKNESS,
      }
    );
    const postCount = Math.max(1, Math.floor(length / POST_SPACING)) + 1;
    for (let index = 0; index < postCount; index += 1) {
      const t = postCount === 1 ? 0.5 : index / (postCount - 1);
      const x = fromX + (toX - fromX) * t;
      hardware.push(
        {
          x,
          y: postY,
          z: z + railCenter,
          sx: POST_THICKNESS,
          sy: POST_HEIGHT,
          sz: POST_THICKNESS,
        },
        {
          x,
          y: postY,
          z: z - railCenter,
          sx: POST_THICKNESS,
          sy: POST_HEIGHT,
          sz: POST_THICKNESS,
        }
      );
    }
  }

  return { planks, hardware };
}

/**
 * Orbit pose that keeps the main disk, the bridge, and the shore plots in frame.
 * The camera sits to the east and looks back along the bridge.
 */
export function shoreOverviewPose(includeLegendaries: boolean): ShoreOverviewPose {
  return {
    targetX: 36,
    targetY: 1,
    targetZ: -4,
    azimuth: 1.7,
    polar: 1,
    distance: includeLegendaries ? 148 : 140,
    far: 400,
    fogNear: 72,
    fogFar: 300,
  };
}
