import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "../../../components/islandFiber";
import {
  ENTER_BLEND_SECONDS,
  EXIT_BLEND_SECONDS,
  STICK_DEADZONE,
  WALK_GROUND_Y,
  WALK_START,
  applyStick,
  clearWalkStick,
  eyePose,
  noteWalkActivity,
  orbitCameraPosition,
  smoothstep,
  walkFrameDelta,
  type IslandWalkControl,
  type WalkWorld,
} from "../../_lib/islandWalk";

type OrbitDestination = {
  azimuth: number;
  polar: number;
  distance: number;
  desiredAzimuth: number;
  desiredPolar: number;
  desiredDistance: number;
  desiredTarget: [number, number, number];
};

/**
 * Eye-level camera inside the rotated island group.
 * Stick values are read from the shared control object. This component
 * never writes React state.
 */
export default function IslandWalkRig({
  controlRef,
  worldRef,
  controlsRef,
}: {
  controlRef: React.MutableRefObject<IslandWalkControl>;
  worldRef: React.MutableRefObject<WalkWorld>;
  controlsRef: React.MutableRefObject<OrbitDestination>;
}) {
  const anchor = useRef<THREE.Group>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const blendMode = useRef<string>("");
  const scratch = useMemo(
    () => ({
      fromPos: new THREE.Vector3(),
      toPos: new THREE.Vector3(),
      fromQuat: new THREE.Quaternion(),
      toQuat: new THREE.Quaternion(),
      eye: new THREE.Vector3(),
      look: new THREE.Vector3(),
      // Match the real camera's -Z forward axis in both walk and exit blends.
      // Object3D.lookAt aims +Z and would turn the view away from the island.
      holder: new THREE.PerspectiveCamera(),
    }),
    []
  );

  useFrame(({ camera }, delta) => {
    const control = controlRef.current;
    const resumeFromIdle = control.dropDelta;
    control.dropDelta = false;
    const dt = walkFrameDelta(delta, resumeFromIdle);

    if (control.mode === "off") {
      blendMode.current = "";
      control.moving = false;
      if (!control.ownsCamera) control.activity = "ambient";
      if (shadow.current) shadow.current.visible = false;
      return;
    }

    const parent = anchor.current?.parent;
    if (!parent) return;
    parent.updateWorldMatrix(true, false);

    if (control.mode === "walk") {
      blendMode.current = "";
      const step = applyStick(
        { x: control.x, z: control.z, yaw: control.yaw },
        { x: control.stickX, y: control.stickY },
        dt,
        worldRef.current
      );
      control.x = step.pose.x;
      control.z = step.pose.z;
      control.yaw = step.pose.yaw;
      control.moving = step.moving;
      placeEye(camera, control, parent, scratch);
      if (shadow.current) {
        shadow.current.visible = true;
        shadow.current.position.set(control.x, WALK_GROUND_Y + 0.025, control.z);
      }
      noteWalkActivity(control);
      return;
    }

    if (blendMode.current !== control.mode) {
      blendMode.current = control.mode;
      control.blend = 0;
      scratch.fromPos.copy(camera.position);
      scratch.fromQuat.copy(camera.quaternion);
      if (control.mode === "enter") {
        writeEyeTarget(control, parent, scratch);
      } else {
        writeOrbitTarget(controlsRef.current, scratch);
      }
    }

    const duration =
      control.mode === "exit" ? EXIT_BLEND_SECONDS : ENTER_BLEND_SECONDS;
    control.blend =
      duration <= 0 ? 1 : Math.min(1, control.blend + dt / duration);
    const t = smoothstep(control.blend);
    camera.position.lerpVectors(scratch.fromPos, scratch.toPos, t);
    camera.quaternion.copy(scratch.fromQuat).slerp(scratch.toQuat, t);
    control.moving = true;
    control.ownsCamera = true;
    if (shadow.current) {
      shadow.current.visible = control.mode === "enter";
      shadow.current.position.set(control.x, WALK_GROUND_Y + 0.025, control.z);
    }

    if (control.blend < 1) {
      noteWalkActivity(control);
      return;
    }

    camera.position.copy(scratch.toPos);
    camera.quaternion.copy(scratch.toQuat);
    if (control.mode === "enter") {
      control.mode = "walk";
      control.moving =
        Math.abs(control.stickX) >= STICK_DEADZONE ||
        Math.abs(control.stickY) >= STICK_DEADZONE;
      noteWalkActivity(control);
      return;
    }

    handBackToOrbit(control, controlsRef.current);
    blendMode.current = "";
    if (shadow.current) shadow.current.visible = false;
  });

  return (
    <group ref={anchor}>
      <mesh
        ref={shadow}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[WALK_START.x, WALK_GROUND_Y + 0.025, WALK_START.z]}
        visible={false}
      >
        <circleGeometry args={[0.32, 20]} />
        <meshBasicMaterial
          color="#14532d"
          transparent
          opacity={0.42}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

function placeEye(
  camera: THREE.Camera,
  control: IslandWalkControl,
  parent: THREE.Object3D,
  scratch: Scratch
) {
  writeEyeTarget(control, parent, scratch);
  camera.position.copy(scratch.toPos);
  camera.quaternion.copy(scratch.toQuat);
}

function writeEyeTarget(
  control: IslandWalkControl,
  parent: THREE.Object3D,
  scratch: Scratch
) {
  const eye = eyePose({ x: control.x, z: control.z, yaw: control.yaw });
  scratch.eye.set(eye.x, eye.y, eye.z);
  scratch.look.set(eye.lookX, eye.lookY, eye.lookZ);
  parent.localToWorld(scratch.eye);
  parent.localToWorld(scratch.look);
  scratch.holder.position.copy(scratch.eye);
  scratch.holder.up.set(0, 1, 0);
  scratch.holder.lookAt(scratch.look);
  scratch.toPos.copy(scratch.eye);
  scratch.toQuat.copy(scratch.holder.quaternion);
}

function writeOrbitTarget(controls: OrbitDestination, scratch: Scratch) {
  const target = {
    x: controls.desiredTarget[0],
    y: controls.desiredTarget[1],
    z: controls.desiredTarget[2],
  };
  const position = orbitCameraPosition(
    target,
    controls.desiredAzimuth,
    controls.desiredPolar,
    controls.desiredDistance
  );
  scratch.toPos.set(position.x, position.y, position.z);
  scratch.holder.position.copy(scratch.toPos);
  scratch.holder.up.set(0, 1, 0);
  scratch.holder.lookAt(target.x, target.y, target.z);
  scratch.toQuat.copy(scratch.holder.quaternion);
}

function handBackToOrbit(
  control: IslandWalkControl,
  controls: OrbitDestination
) {
  controls.azimuth = controls.desiredAzimuth;
  controls.polar = controls.desiredPolar;
  controls.distance = controls.desiredDistance;
  control.mode = "off";
  control.moving = false;
  control.ownsCamera = false;
  control.blend = 1;
  control.snap += 1;
  clearWalkStick(control);
  noteWalkActivity(control);
}

type Scratch = {
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromQuat: THREE.Quaternion;
  toQuat: THREE.Quaternion;
  eye: THREE.Vector3;
  look: THREE.Vector3;
  holder: THREE.PerspectiveCamera;
};
