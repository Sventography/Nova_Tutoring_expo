import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import ChibiHead from "./ChibiHead";
import { mergePaintedParts, type PaintedPart } from "./chibiGeometry";

type Variant = "star_throw" | "party_3d" | "party_3d_2";
type Vec3 = [number, number, number];

const NOVA_PALETTE = {
  dress: "#e5263f",
  trim: "#251f28",
  skin: "#ffd4bd",
  hair: "#242126",
  iris: "#bd2038",
  horn: "#ec3045",
  tail: "#19161e",
} as const;

/** Static figurine geometry; the island owns movement and every action prop. */
export function createChibiBodyGeometry(variant: Variant) {
  // Action variants keep Nova's identity; their effects supply the party colors.
  const { dress, trim, skin } = NOVA_PALETTE;
  const parts: PaintedPart[] = [];
  const ball = (position: Vec3, scale: Vec3, color: string) => {
    parts.push({ geometry: new THREE.SphereGeometry(1, 16, 12), position, scale, color });
  };
  const limb = (from: Vec3, to: Vec3, radius: number, color: string) => {
    const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to);
    const direction = end.clone().sub(start);
    const geometry = new THREE.CapsuleGeometry(radius, Math.max(0, direction.length() - 2 * radius), 4, 12);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
    parts.push({ geometry, position: start.add(end).multiplyScalar(0.5).toArray() as Vec3, color });
  };

  for (const side of [-1, 1]) {
    limb([side * 0.12, 0.09, 0], [side * 0.12, 0.32, 0], 0.062, skin);
    ball([side * 0.12, 0.035, 0.05], [0.105, 0.072, 0.15], trim);
    ball([side * 0.12, 0.078, 0.075], [0.095, 0.016, 0.043], dress);
  }

  // A rounded closed bell has a soft hem and real volume from every angle.
  const profile = [
    [0.001, 0.205], [0.17, 0.205], [0.25, 0.215], [0.282, 0.24],
    [0.29, 0.28], [0.28, 0.34], [0.255, 0.41], [0.217, 0.49],
    [0.184, 0.56], [0.15, 0.6], [0.001, 0.6],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  parts.push({ geometry: new THREE.LatheGeometry(profile, 24), scale: [1, 1, 0.86], color: dress });
  ball([0, 0.615, 0], [0.187, 0.167, 0.145], dress);
  ball([0, 0.77, 0], [0.075, 0.08, 0.07], skin);
  parts.push({ geometry: new THREE.TorusGeometry(0.279, 0.017, 6, 24), position: [0, 0.24, 0], rotation: [Math.PI / 2, 0, 0], scale: [1, 0.86, 1], color: trim });
  for (const side of [-1, 1]) ball([side * 0.055, 0.66, 0.137], [0.066, 0.046, 0.028], trim);
  ball([0, 0.66, 0.163], [0.027, 0.033, 0.025], trim);

  for (const side of [-1, 1]) {
    const raised = variant === "star_throw" && side === 1;
    const shoulder: Vec3 = [side * 0.19, 0.66, 0];
    const hand: Vec3 = raised ? [0.49, 0.96, 0.035] : [side * 0.35, 0.48, 0.045];
    limb(shoulder, hand, 0.058, skin);
    ball(shoulder, [0.095, 0.09, 0.093], dress);
    ball(hand, [0.072, 0.076, 0.065], skin);
  }

  // Small, curved horns grow out of the hair; they are not billboard decals.
  for (const side of [-1, 1]) {
    const horn = new THREE.LatheGeometry([
      [0, 0], [0.052, 0], [0.062, 0.035], [0.053, 0.09],
      [0.034, 0.16], [0.012, 0.225], [0, 0.265],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 16);
    const points = horn.getAttribute("position");
    for (let vertex = 0; vertex < points.count; vertex++) {
      const t = points.getY(vertex) / 0.265;
      points.setX(vertex, points.getX(vertex) + side * (0.085 * Math.sin(t * Math.PI * 0.8)));
      points.setZ(vertex, points.getZ(vertex) - 0.025 * t);
    }
    horn.computeVertexNormals();
    parts.push({ geometry: horn, position: [side * 0.235, 1.32, 0.005], scale: [0.85, 0.72, 0.85], color: NOVA_PALETTE.horn });
  }

  // A little red bow sits forward of the right horn, matching Nova's mascot art.
  for (const side of [-1, 1]) {
    parts.push({
      geometry: new THREE.SphereGeometry(1, 12, 8),
      position: [0.265 + side * 0.047, 1.295, 0.235],
      scale: [0.064, 0.047, 0.025], rotation: [0, 0.3, side * -0.28], color: dress,
    });
  }
  ball([0.265, 1.295, 0.257], [0.025, 0.034, 0.024], NOVA_PALETTE.horn);

  // The black tail leaves the back of the dress and curls clear of its silhouette.
  const tail = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.49, -0.16),
    new THREE.Vector3(-0.16, 0.43, -0.29),
    new THREE.Vector3(-0.36, 0.42, -0.30),
    new THREE.Vector3(-0.49, 0.54, -0.24),
    new THREE.Vector3(-0.48, 0.72, -0.16),
    new THREE.Vector3(-0.54, 0.81, -0.10),
  ]);
  parts.push({ geometry: new THREE.TubeGeometry(tail, 28, 0.026, 8, false), color: NOVA_PALETTE.tail });
  const spade = new THREE.Shape();
  spade.moveTo(0, 0.13);
  spade.bezierCurveTo(-0.032, 0.084, -0.11, 0.048, -0.086, -0.002);
  spade.quadraticCurveTo(-0.056, -0.034, 0, 0.016);
  spade.quadraticCurveTo(0.056, -0.034, 0.086, -0.002);
  spade.bezierCurveTo(0.11, 0.048, 0.032, 0.084, 0, 0.13);
  spade.closePath();
  const tip = new THREE.ExtrudeGeometry(spade, {
    depth: 0.03, bevelEnabled: true, bevelSegments: 2,
    steps: 1, bevelSize: 0.009, bevelThickness: 0.009, curveSegments: 6,
  });
  tip.translate(0, 0, -0.015);
  tip.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tail.getTangent(1).normalize()));
  parts.push({ geometry: tip, position: tail.getPoint(1).toArray() as Vec3, color: NOVA_PALETTE.tail });
  return mergePaintedParts(parts);
}

export default function ChibiResidentBody({ variant }: { variant: Variant }) {
  const body = useMemo(() => createChibiBodyGeometry(variant), [variant]);
  useEffect(() => () => body.dispose(), [body]);
  return (
    <group>
      <mesh geometry={body}>
        <meshStandardMaterial vertexColors roughness={0.6} />
      </mesh>
      <group position={[0, 1.075, 0.025]}>
        <ChibiHead skin={NOVA_PALETTE.skin} hair={NOVA_PALETTE.hair} iris={NOVA_PALETTE.iris} hairStyle="bob" />
      </group>
    </group>
  );
}
