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
} from "../../features/adaptiveIsland/districts";
import { WALK_GROUND_Y, type WalkBridge, type WalkPad, type WalkPoint } from "./islandWalk";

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

function deckLength(deck: ShoreDeck): number {
  return Math.hypot(deck.to.x - deck.from.x, deck.to.z - deck.from.z);
}

export function shoreWalkLayout(
  districts: readonly ShoreDistrictRef[]
): ShoreWalkLayout {
  const pads: WalkPad[] = [];
  const bridges: WalkBridge[] = [];
  const decks: ShoreDeck[] = [];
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
      bridges.push({
        id: `bridge:home:${district.id}`,
        from: { x: local.x * scale, z: local.z * scale },
        to: { x: local.x, z: local.z },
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
      bridges.push({
        id: `bridge:${previous.id}:${district.id}`,
        from: { x: previous.local.x, z: previous.local.z },
        to: { x: local.x, z: local.z },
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
    previous = { id: district.id, local, world };
  });

  return { pads, bridges, decks };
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
    targetX: 55,
    targetY: 1,
    targetZ: 4,
    azimuth: 1.5,
    polar: 1.25,
    distance: includeLegendaries ? 75 : 55,
    far: 240,
    fogNear: 40,
    fogFar: 280,
  };
}
