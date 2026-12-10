import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "../../../components/islandFiber";
import { ISLAND_ORBIT_LAB_ENABLED } from "../../_lib/islandPrototypeFlags";
import {
  ISLAND_WALK_GROUND_Y,
  WALK_START,
  resolveWalk,
  walkCameraActive,
  walkStick,
} from "../../_lib/islandWalk";

const SPEED = 3.35;

/**
 * Third-person stroll. The orbit camera yields while this is mounted.
 * Motion stays slow, level, and without head bob so it is easier on kids.
 */
export default function IslandWalker() {
  const group = useRef<THREE.Group>(null);
  const pos = useRef({ x: WALK_START.x, z: WALK_START.z });
  const yaw = useRef(0);
  const { camera } = useThree();
  const scratch = useMemo(
    () => ({
      forward: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(0, 1, 0),
      desired: new THREE.Vector3(),
      look: new THREE.Vector3(),
      world: new THREE.Vector3(),
      parentQuat: new THREE.Quaternion(),
      inv: new THREE.Quaternion(),
      localForward: new THREE.Vector3(),
      localRight: new THREE.Vector3(),
    }),
    []
  );

  useFrame((_, delta) => {
    if (!walkCameraActive.current || !group.current) return;
    const dt = Math.min(delta, 0.05);
    const stick = walkStick.current;
    const mag = Math.min(1, Math.hypot(stick.x, stick.y));

    if (mag > 0.14) {
      camera.getWorldDirection(scratch.forward);
      scratch.forward.y = 0;
      if (scratch.forward.lengthSq() < 1e-6) scratch.forward.set(0, 0, -1);
      scratch.forward.normalize();
      scratch.right.crossVectors(scratch.up, scratch.forward).normalize();

      const parent = group.current.parent;
      if (parent) {
        parent.getWorldQuaternion(scratch.parentQuat);
        scratch.inv.copy(scratch.parentQuat).invert();
        scratch.localForward.copy(scratch.forward).applyQuaternion(scratch.inv);
        scratch.localRight.copy(scratch.right).applyQuaternion(scratch.inv);
      } else {
        scratch.localForward.copy(scratch.forward);
        scratch.localRight.copy(scratch.right);
      }
      scratch.localForward.y = 0;
      scratch.localRight.y = 0;
      if (scratch.localForward.lengthSq() > 1e-6) scratch.localForward.normalize();
      if (scratch.localRight.lengthSq() > 1e-6) scratch.localRight.normalize();

      const step = SPEED * mag * dt;
      const dx =
        (scratch.localRight.x * stick.x + scratch.localForward.x * stick.y) * step;
      const dz =
        (scratch.localRight.z * stick.x + scratch.localForward.z * stick.y) * step;
      const next = resolveWalk(
        pos.current.x + dx,
        pos.current.z + dz,
        ISLAND_ORBIT_LAB_ENABLED
      );
      const movedX = next.x - pos.current.x;
      const movedZ = next.z - pos.current.z;
      pos.current = next;
      if (movedX * movedX + movedZ * movedZ > 1e-6) {
        const targetYaw = Math.atan2(movedX, movedZ);
        let diff = targetYaw - yaw.current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        yaw.current += diff * (1 - Math.exp(-8 * dt));
      }
    }

    group.current.position.set(pos.current.x, ISLAND_WALK_GROUND_Y, pos.current.z);
    group.current.rotation.y = yaw.current;
    group.current.getWorldPosition(scratch.world);

    const parentYaw = group.current.parent ? group.current.parent.rotation.y : 0;
    const worldYaw = yaw.current + parentYaw;
    scratch.desired.set(
      scratch.world.x - Math.sin(worldYaw) * 4.4,
      scratch.world.y + 2.35,
      scratch.world.z - Math.cos(worldYaw) * 4.4
    );
    if (camera.position.distanceTo(scratch.desired) > 6) {
      camera.position.copy(scratch.desired);
    } else {
      camera.position.lerp(scratch.desired, 1 - Math.exp(-3.4 * dt));
    }
    scratch.look.set(scratch.world.x, scratch.world.y + 0.85, scratch.world.z);
    camera.lookAt(scratch.look);
  });

  return (
    <group ref={group} position={[WALK_START.x, ISLAND_WALK_GROUND_Y, WALK_START.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.28, 16]} />
        <meshBasicMaterial color="#14532d" transparent opacity={0.35} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0.38, 0]}>
        <sphereGeometry args={[0.22, 14, 12]} />
        <meshStandardMaterial color="#7dd3c7" roughness={0.72} />
      </mesh>
      <mesh position={[0, 0.72, 0]}>
        <sphereGeometry args={[0.16, 14, 12]} />
        <meshStandardMaterial color="#ffd4bd" roughness={0.7} />
      </mesh>
      <mesh position={[-0.05, 0.76, 0.13]}>
        <sphereGeometry args={[0.025, 8, 8]} />
        <meshStandardMaterial color="#243044" roughness={0.4} />
      </mesh>
      <mesh position={[0.05, 0.76, 0.13]}>
        <sphereGeometry args={[0.025, 8, 8]} />
        <meshStandardMaterial color="#243044" roughness={0.4} />
      </mesh>
    </group>
  );
}
