import type * as THREE from "three";

export type NovaVariant = "star_throw" | "party_3d" | "party_3d_2";

export interface TrailerResident {
  /** Feet at local y=0. The host owns this group's transform. */
  readonly root: THREE.Group;
  /** Absolute scene time in seconds. Does not request a render. */
  update(timeSeconds: number): void;
  /** Releases only this resident's geometry and material. Safe to call twice. */
  dispose(): void;
}

export function createNova(three: typeof THREE, variant?: NovaVariant): TrailerResident;

export function createLunis(three: typeof THREE): TrailerResident;
