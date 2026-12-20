import React, { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "../islandFiber";
import {
  createLunis,
  createNova,
  type NovaVariant,
  type TrailerResident,
} from "./TrailerResidents";

type GuideProps = {
  variant: NovaVariant | "lunis";
  reduceMotion: boolean;
};

// The Island still owns which residents exist, gestures, selection and props.
// Each mounted guide owns its own scene nodes and disposable GPU resources.
export default function IslandGuide({ variant, reduceMotion }: GuideProps) {
  const host = useRef<THREE.Group>(null);
  const model = useRef<TrailerResident | null>(null);

  useLayoutEffect(() => {
    const group = host.current;
    if (!group) return;
    const actor = variant === "lunis" ? createLunis(THREE) : createNova(THREE, variant);
    model.current = actor;
    group.add(actor.root);
    return () => {
      model.current = null;
      group.remove(actor.root);
      actor.dispose();
    };
  }, [variant]);

  // Switching to reduced motion must not freeze a blink or leave Lunis in midair.
  useLayoutEffect(() => {
    if (reduceMotion) model.current?.update(0);
    if (variant === "lunis" && host.current) {
      host.current.position.y = 0;
      host.current.rotation.y = 0.2;
    }
  }, [reduceMotion, variant]);

  useFrame(({ clock }) => {
    if (reduceMotion || !host.current || !model.current) return;
    const t = clock.elapsedTime;
    model.current.update(t);
    if (variant === "lunis") {
      const hop = Math.max(0, Math.sin(t * 1.3));
      host.current.position.y = hop * hop * 0.075;
      host.current.rotation.y = 0.2 + Math.sin(t * 0.68) * 0.09;
    }
  });

  if (variant !== "lunis") return <group ref={host} />;
  return (
    <group position={[0.28, 0.92, 0.82]}>
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.76, 0.52, 1]}>
        <circleGeometry args={[0.19, 24]} />
        <meshBasicMaterial color="#020617" transparent opacity={0.2} depthWrite={false} />
      </mesh>
      <group ref={host} scale={0.47} />
    </group>
  );
}
