import { Box3, InstancedMesh, Matrix4, Mesh, Object3D, Vector3 } from "three";
import { DECK_CLEARANCE_MIN_X, DISTRICT_SHORE_X } from "./islandBridges";

/** IslandBase group. Its disk and cone are not decorations on the deck. */
export const ISLAND_BASE_NAME = "island-base";

const plot = new Box3(
  new Vector3(DISTRICT_SHORE_X - 6.2, -0.6, -2.2),
  new Vector3(DISTRICT_SHORE_X + 6.2, 3.2, 2.2)
);
const deck = new Box3(
  new Vector3(DECK_CLEARANCE_MIN_X, -0.6, -2.2),
  new Vector3(DISTRICT_SHORE_X - 6.2, 3.2, 2.2)
);

export function hitsShoreParcel(box: Box3): boolean {
  return plot.intersectsBox(box) || deck.intersectsBox(box);
}

/**
 * True when a mesh outside the shore group and outside the island base
 * intersects a shore plot or the deck corridor.
 */
export function sceneBlocksShore(scene: Object3D, shore: Object3D | null): boolean {
  const bounds = new Box3();
  const instance = new Matrix4();
  let blocked = false;
  scene.traverse((node) => {
    if (blocked || !(node instanceof Mesh)) return;
    for (let parent: Object3D | null = node; parent; parent = parent.parent) {
      if (shore && parent === shore) return;
      if (parent.name === ISLAND_BASE_NAME) return;
    }
    const geometry = node.geometry;
    if (!geometry) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (!geometry.boundingBox) {
      blocked = true;
      return;
    }
    if (node instanceof InstancedMesh) {
      for (let index = 0; !blocked && index < node.count; index += 1) {
        node.getMatrixAt(index, instance);
        if (
          hitsShoreParcel(
            bounds.copy(geometry.boundingBox).applyMatrix4(instance).applyMatrix4(node.matrixWorld)
          )
        ) {
          blocked = true;
        }
      }
      return;
    }
    if (hitsShoreParcel(bounds.copy(geometry.boundingBox).applyMatrix4(node.matrixWorld))) {
      blocked = true;
    }
  });
  return blocked;
}
