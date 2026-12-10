import React, { useRef } from "react";
import * as THREE from "three";
import { useFrame } from "../../../components/islandFiber";
import { advanceOrbit } from "../../_lib/islandOrbitMath";
import { ORBIT_LAB_LOCAL_POSITION } from "../../_lib/islandWalk";

const DISPLAY_RADIUS = 0.46;

/**
 * Small storybook dais: stone rings like the observatory, a warm star,
 * and one planet on a gold ring. Tapping opens the play screen.
 */
export default function OrbitLabLandmark({ onOpen }: { onOpen: () => void }) {
  const planet = useRef<THREE.Mesh>(null);
  const angle = useRef(0.6);

  useFrame((_, delta) => {
    const next = advanceOrbit(1.15, angle.current, Math.min(delta, 0.05) * 0.72);
    angle.current = next.angle;
    if (!planet.current) return;
    planet.current.position.x = Math.cos(next.angle) * DISPLAY_RADIUS;
    planet.current.position.z = Math.sin(next.angle) * DISPLAY_RADIUS;
  });

  return (
    <group
      position={[
        ORBIT_LAB_LOCAL_POSITION.x,
        ORBIT_LAB_LOCAL_POSITION.y,
        ORBIT_LAB_LOCAL_POSITION.z,
      ]}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
    >
      <mesh position={[0, 0.08, 0]}>
        <cylinderGeometry args={[0.78, 0.86, 0.16, 24]} />
        <meshStandardMaterial color="#c8d5df" roughness={0.88} />
      </mesh>
      <mesh position={[0, 0.18, 0]}>
        <cylinderGeometry args={[0.5, 0.58, 0.1, 20]} />
        <meshStandardMaterial color="#73869a" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[DISPLAY_RADIUS, 0.016, 8, 40]} />
        <meshStandardMaterial
          color="#f6d66f"
          emissive="#f6d66f"
          emissiveIntensity={0.28}
          roughness={0.42}
          metalness={0.15}
        />
      </mesh>
      <mesh position={[0, 0.5, 0]}>
        <sphereGeometry args={[0.2, 12, 10]} />
        <meshBasicMaterial color="#f6d66f" transparent opacity={0.16} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0.5, 0]}>
        <sphereGeometry args={[0.11, 16, 12]} />
        <meshStandardMaterial
          color="#ffd377"
          emissive="#ffb020"
          emissiveIntensity={0.75}
          roughness={0.38}
        />
      </mesh>
      <mesh ref={planet} position={[DISPLAY_RADIUS, 0.5, 0]}>
        <sphereGeometry args={[0.055, 12, 10]} />
        <meshStandardMaterial
          color="#77cbbd"
          emissive="#2dd4bf"
          emissiveIntensity={0.22}
          roughness={0.46}
        />
      </mesh>
      <mesh position={[0, 0.55, 0]}>
        <sphereGeometry args={[0.9, 10, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}
