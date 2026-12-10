/**
 * Basic stroll on the main lawn.
 *
 * The island is a storybook diorama: landmarks sit on a grass cylinder, and
 * the four expansions are separate pads. This prototype keeps the walker on
 * the central disk and pushes them out of a few landmark footprints. It does
 * not collide with every rock, tree, or bridge. See the pull request for the
 * art, performance, and comfort work a real walking mode would need.
 */

export const ISLAND_WALK_RADIUS = 11.5;
export const ISLAND_WALK_GROUND_Y = 0.69;
export const ORBIT_LAB_LOCAL_POSITION = { x: 1.55, y: 0.69, z: 5.15 } as const;

/** Mirrors the landmark anchors in NovaIsland3DScene. Radii are footprints, not mesh bounds. */
export const WALK_BLOCKERS: readonly { x: number; z: number; radius: number; id: string }[] = [
  { id: "study_grove", x: -4.45, z: -1.1, radius: 1.15 },
  { id: "starlight_garden", x: -2.95, z: 2.8, radius: 1.25 },
  { id: "nova_library", x: 0.2, z: -1.5, radius: 1.35 },
  { id: "whisperwind_mill", x: -2.45, z: -3.55, radius: 1.2 },
  { id: "learning_falls", x: 3.2, z: 2.7, radius: 1.2 },
  { id: "moonwell", x: -0.45, z: 1.75, radius: 0.95 },
  { id: "sky_observatory", x: 4.2, z: -1.25, radius: 1.35 },
  { id: "companion_habitat", x: 1.75, z: -4.2, radius: 1.25 },
  { id: "orbit_lab", x: ORBIT_LAB_LOCAL_POSITION.x, z: ORBIT_LAB_LOCAL_POSITION.z, radius: 1.05 },
];

export const WALK_START = { x: 0.35, z: 3.55 };

/**
 * Shared with the orbit camera. The scene sets this while Walk is on so the
 * orbit rig does not fight the follow camera. Always false unless that mode
 * is actually running.
 */
export const walkCameraActive = { current: false };
export const walkStick = { current: { x: 0, y: 0 } };
export const walkStickClaimed = { current: false };

export function clampToDisk(
  x: number,
  z: number,
  radius = ISLAND_WALK_RADIUS
): { x: number; z: number } {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { x: WALK_START.x, z: WALK_START.z };
  const len = Math.hypot(x, z);
  if (len <= radius || len === 0) return { x, z };
  const scale = radius / len;
  return { x: x * scale, z: z * scale };
}

export function resolveWalk(
  x: number,
  z: number,
  blockOrbitLab = true
): { x: number; z: number } {
  let px = Number.isFinite(x) ? x : WALK_START.x;
  let pz = Number.isFinite(z) ? z : WALK_START.z;

  for (let pass = 0; pass < 3; pass += 1) {
    const edge = clampToDisk(px, pz);
    px = edge.x;
    pz = edge.z;

    for (const blocker of WALK_BLOCKERS) {
      if (!blockOrbitLab && blocker.id === "orbit_lab") continue;
      const dx = px - blocker.x;
      const dz = pz - blocker.z;
      const dist = Math.hypot(dx, dz);
      if (dist >= blocker.radius) continue;
      if (dist < 1e-6) {
        px += blocker.radius;
        continue;
      }
      const scale = blocker.radius / dist;
      px = blocker.x + dx * scale;
      pz = blocker.z + dz * scale;
    }
  }

  return clampToDisk(px, pz);
}

export function clearWalkInput() {
  walkStick.current = { x: 0, y: 0 };
  walkStickClaimed.current = false;
}
