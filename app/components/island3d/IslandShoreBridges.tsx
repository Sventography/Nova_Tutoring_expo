import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { BoxGeometry, InstancedMesh, MeshStandardMaterial, Object3D } from "three";
import {
  bridgeInstances,
  type BridgeInstance,
  type ShoreDeck,
} from "../../_lib/islandBridges";

/**
 * Planks and rails for the shore bridges. One box geometry, two materials,
 * two instanced meshes. Matrices are written when the deck list changes,
 * not on each frame.
 */
export default function IslandShoreBridges({
  decks,
}: {
  decks: readonly ShoreDeck[];
}) {
  const built = useMemo(() => bridgeInstances(decks), [decks]);
  const resources = useMemo(() => {
    const box = new BoxGeometry(1, 1, 1);
    const wood = new MeshStandardMaterial({ color: "#c4a574", roughness: 0.9 });
    const dark = new MeshStandardMaterial({ color: "#7c563c", roughness: 0.92 });
    return { box, wood, dark };
  }, []);

  useEffect(
    () => () => {
      resources.box.dispose();
      resources.wood.dispose();
      resources.dark.dispose();
    },
    [resources]
  );

  if (built.planks.length === 0) return null;

  return (
    <group>
      <BridgeInstances
        geometry={resources.box}
        material={resources.wood}
        items={built.planks}
      />
      <BridgeInstances
        geometry={resources.box}
        material={resources.dark}
        items={built.hardware}
      />
    </group>
  );
}

function BridgeInstances({
  geometry,
  material,
  items,
}: {
  geometry: BoxGeometry;
  material: MeshStandardMaterial;
  items: readonly BridgeInstance[];
}) {
  const ref = useRef<InstancedMesh>(null);
  const scratch = useMemo(() => new Object3D(), []);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    items.forEach((item, index) => {
      scratch.position.set(item.x, item.y, item.z);
      scratch.scale.set(item.sx, item.sy, item.sz);
      scratch.rotation.set(0, 0, 0);
      scratch.updateMatrix();
      mesh.setMatrixAt(index, scratch.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, scratch]);

  return (
    <instancedMesh
      key={items.length}
      ref={ref}
      args={[geometry, material, items.length]}
      frustumCulled
    />
  );
}
