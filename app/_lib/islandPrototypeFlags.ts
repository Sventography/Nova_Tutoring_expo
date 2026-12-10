/**
 * Prototype gates for the 3D Island. Both default OFF so they cannot appear
 * in the 2.0 TestFlight / production bundle unless someone turns them on.
 *
 * Local session (no EAS build, no build-number change):
 *   EXPO_PUBLIC_ISLAND_ORBIT_LAB=1 EXPO_PUBLIC_ISLAND_WALKING=1 npx expo start
 *
 * One-line device override while iterating: flip the FORCE_* constants below
 * to true, reload Metro, then set them back to false before sharing the branch.
 * Do not set the public env vars in EAS production or preview.
 */

const FORCE_ISLAND_ORBIT_LAB = false;
const FORCE_ISLAND_WALKING = false;

function envOn(value: string | undefined): boolean {
  return value === "1" || value === "true";
}

/** Landmark + Orbit Lab play screen. */
export const ISLAND_ORBIT_LAB_ENABLED =
  FORCE_ISLAND_ORBIT_LAB ||
  envOn(process.env.EXPO_PUBLIC_ISLAND_ORBIT_LAB);

/** On-screen joystick and third-person stroll. Independent of Orbit Lab. */
export const ISLAND_WALKING_ENABLED =
  FORCE_ISLAND_WALKING ||
  envOn(process.env.EXPO_PUBLIC_ISLAND_WALKING);
