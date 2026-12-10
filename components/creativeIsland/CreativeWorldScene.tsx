import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, PanResponder, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "../islandFiber";
import {
  BRIDGE_HALF_WIDTH, destinationPosition, LANDMARKS, moveWalker, nearbyLandmark, obscuresWalker,
  WORLD_GROUND, WORLD_PADS,
  type DistrictId, type WorldDestination, type WorldPoint, type WorldStick,
} from "../../features/creativeIsland/world";

type Props = {
  mode: "overview" | "explore";
  unlocked: { music: boolean; painting: boolean; writing: boolean };
  destination: WorldDestination;
  travelToken: number;
  active: boolean;
  onNearChange: (id: DistrictId | null) => void;
  onLandmarkPress: (id: DistrictId) => void;
};
type OrbitInput = { azimuth: number; polar: number; zoom: number };
const GOLD = "#edc27c";
const CREAM = "#fff0cb";
const DISTRICT_COLORS: Record<WorldDestination, string> = {
  home: "#719c80", music: "#b593a7", painting: "#cca783", writing: "#879fb5", science: "#7faeaa",
};

class SceneBoundary extends React.Component<{ children: React.ReactNode; onRetry: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <View style={styles.failure}>
      <Text style={styles.failureTitle}>The 3D world paused</Text>
      <Text style={styles.failureText}>Your draft is still here. Reload the scene, or use the studio list to keep creating.</Text>
      <Pressable accessibilityRole="button" onPress={this.props.onRetry} style={styles.retry}>
        <Text style={styles.retryText}>Reload 3D</Text>
      </Pressable>
    </View>;
  }
}

/** Procedural 3D art; the release Island renderer and its data are not modified. */
export default function CreativeWorldScene(props: Props) {
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [retry, setRetry] = useState(0);
  const stick = useRef<WorldStick>({ x: 0, y: 0 });
  const walker = useRef<WorldPoint>(destinationPosition(props.destination));
  const orbit = useRef<OrbitInput>({ azimuth: 0.42, polar: 0.69, zoom: 1 });
  const inputAllowed = useRef(props.active && props.mode === "overview");
  const gestureStart = useRef({ azimuth: 0, polar: 0, pinch: 0, zoom: 1 });
  const glCancelled = useRef(false);
  const running = props.active && foreground;
  inputAllowed.current = running && props.mode === "overview";

  useEffect(() => {
    glCancelled.current = false;
    const subscription = AppState.addEventListener("change", (state) => {
      setForeground(state === "active");
      stick.current = { x: 0, y: 0 };
    });
    const documentRef = Platform.OS === "web" ? (globalThis as any).document : undefined;
    const browserRef = Platform.OS === "web" ? (globalThis as any).window : undefined;
    const visibility = () => {
      setForeground(!documentRef?.hidden);
      stick.current = { x: 0, y: 0 };
    };
    const blur = () => { stick.current = { x: 0, y: 0 }; };
    documentRef?.addEventListener("visibilitychange", visibility);
    browserRef?.addEventListener("blur", blur);
    return () => {
      subscription.remove();
      documentRef?.removeEventListener("visibilitychange", visibility);
      browserRef?.removeEventListener("blur", blur);
      glCancelled.current = true;
      stick.current = { x: 0, y: 0 };
    };
  }, []);

  useEffect(() => {
    stick.current = { x: 0, y: 0 };
    if (!running || props.mode !== "explore") props.onNearChange(null);
  }, [running, props.mode, props.travelToken, props.onNearChange]);

  const gestures = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_event, gesture) =>
      inputAllowed.current && (gesture.numberActiveTouches > 1 || Math.abs(gesture.dx) + Math.abs(gesture.dy) > 5),
    onPanResponderGrant: (event) => {
      const touches = event.nativeEvent.touches;
      gestureStart.current = {
        azimuth: orbit.current.azimuth, polar: orbit.current.polar, zoom: orbit.current.zoom,
        pinch: touches.length > 1 ? Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY) : 0,
      };
    },
    onPanResponderMove: (event, gesture) => {
      if (!inputAllowed.current) return;
      const touches = event.nativeEvent.touches;
      if (touches.length > 1) {
        const gap = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
        if (gestureStart.current.pinch === 0) gestureStart.current.pinch = gap;
        if (gap > 5) orbit.current.zoom = Math.max(0.38, Math.min(1.6, gestureStart.current.zoom * gestureStart.current.pinch / gap));
      } else {
        orbit.current.azimuth = gestureStart.current.azimuth - gesture.dx * 0.005;
        orbit.current.polar = Math.max(0.35, Math.min(1.05, gestureStart.current.polar + gesture.dy * 0.003));
      }
    },
  }), []);

  const retryScene = () => {
    glCancelled.current = false;
    stick.current = { x: 0, y: 0 };
    setRetry((value) => value + 1);
  };

  return <View style={styles.container}>
    <View style={StyleSheet.absoluteFillObject} {...gestures.panHandlers}>
      <SceneBoundary key={retry} onRetry={retryScene}>
        <Canvas
          style={StyleSheet.absoluteFillObject}
          releasing={!running}
          frameloop={running ? "always" : "never"}
          dpr={Platform.OS === "web" ? [1, 1.4] : 1}
          camera={{ fov: 44, near: 0.1, far: 380, position: [33, 46, 60] }}
          gl={{ antialias: Platform.OS === "web", alpha: false }}
          onCreated={({ gl }) => {
            const context = (gl as any).getContext?.();
            const endFrame = context?.endFrameEXP;
            if (typeof endFrame === "function") context.endFrameEXP = () => {
              if (!glCancelled.current) endFrame.call(context);
            };
          }}
        >
          <color attach="background" args={["#102638"]} />
          <fog attach="fog" args={["#102638", 140, 300]} />
          <hemisphereLight args={["#d9eff4", "#304c53", 2.2]} />
          <directionalLight position={[18, 40, 20]} color="#ffe4b5" intensity={2.5} />
          <directionalLight position={[-25, 10, -30]} color="#81bec9" intensity={1.1} />
          <WorldArt unlocked={props.unlocked} onLandmarkPress={props.onLandmarkPress} mode={props.mode} walker={walker} />
          <WorldCamera
            mode={props.mode} destination={props.destination} travelToken={props.travelToken}
            stick={stick} orbit={orbit} position={walker} onNearChange={props.onNearChange} active={running}
          />
        </Canvas>
      </SceneBoundary>
    </View>
    {props.mode === "overview" ? <View style={styles.zoom}>
      <Pressable accessibilityRole="button" accessibilityLabel="Zoom in on world" style={styles.zoomButton}
        onPress={() => { orbit.current.zoom = Math.max(0.38, orbit.current.zoom * 0.8); }}><Text style={styles.zoomText}>＋</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Zoom out from world" style={styles.zoomButton}
        onPress={() => { orbit.current.zoom = Math.min(1.6, orbit.current.zoom / 0.8); }}><Text style={styles.zoomText}>−</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Reset world camera" style={styles.zoomButton}
        onPress={() => { orbit.current = { azimuth: 0.42, polar: 0.69, zoom: 1 }; }}><Text style={styles.resetText}>Reset</Text></Pressable>
    </View> : running ? <WalkingControls stick={stick} /> : null}
  </View>;
}

function WalkingControls({ stick }: { stick: React.MutableRefObject<WorldStick> }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const origin = useRef({ x: 0, y: 0 });
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = useCallback(() => {
    stick.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
  }, [stick]);
  const apply = useCallback((dx: number, dy: number) => {
    const distance = Math.hypot(dx, dy);
    const factor = distance > 36 ? 36 / distance : 1;
    const next = { x: dx * factor, y: dy * factor };
    setKnob(next);
    stick.current = { x: next.x / 36, y: -next.y / 36 };
  }, [stick]);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => true,
    onPanResponderGrant: (event) => {
      origin.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
      apply(0, 0);
    },
    onPanResponderMove: (event) => apply(event.nativeEvent.pageX - origin.current.x, event.nativeEvent.pageY - origin.current.y),
    onPanResponderRelease: stop,
    onPanResponderTerminate: stop,
  }), [apply, stop]);
  useEffect(() => {
    const browserRef = Platform.OS === "web" ? (globalThis as any).window : undefined;
    const keys = new Set<string>();
    const directions: Record<string, WorldStick> = {
      arrowup: { x: 0, y: 1 }, w: { x: 0, y: 1 }, arrowdown: { x: 0, y: -1 }, s: { x: 0, y: -1 },
      arrowleft: { x: -1, y: 0 }, a: { x: -1, y: 0 }, arrowright: { x: 1, y: 0 }, d: { x: 1, y: 0 },
    };
    const updateKeys = () => {
      const combined = Array.from(keys).reduce((sum, key) => ({ x: sum.x + directions[key].x, y: sum.y + directions[key].y }), { x: 0, y: 0 });
      apply(combined.x * 36, -combined.y * 36);
    };
    const keyDown = (event: any) => {
      const key = String(event.key).toLowerCase();
      if (!directions[key] || event.metaKey || event.ctrlKey || event.altKey ||
        /input|textarea|select/i.test(event.target?.tagName ?? "") || event.target?.isContentEditable) return;
      event.preventDefault();
      keys.add(key);
      updateKeys();
    };
    const keyUp = (event: any) => {
      const key = String(event.key).toLowerCase();
      if (!keys.has(key)) return;
      keys.delete(key);
      updateKeys();
    };
    const clearKeys = () => { keys.clear(); stop(); };
    browserRef?.addEventListener("keydown", keyDown);
    browserRef?.addEventListener("keyup", keyUp);
    browserRef?.addEventListener("blur", clearKeys);
    return () => {
      browserRef?.removeEventListener("keydown", keyDown);
      browserRef?.removeEventListener("keyup", keyUp);
      browserRef?.removeEventListener("blur", clearKeys);
      if (pulseTimer.current) clearTimeout(pulseTimer.current);
      stick.current = { x: 0, y: 0 };
    };
  }, [stick, apply, stop]);
  return <View style={styles.walkControls}>
    <View style={styles.joystick} {...pan.panHandlers}
      accessibilityLabel="Walking joystick. Drag to move. Release to stop." accessibilityRole="adjustable"
      accessibilityHint="Use the move actions, or the arrow keys on a keyboard. The map also offers instant travel."
      accessibilityActions={[{ name: "moveForward", label: "Move forward" }, { name: "moveBackward", label: "Move backward" }, { name: "moveLeft", label: "Move left" }, { name: "moveRight", label: "Move right" }]}
      onAccessibilityAction={(event) => {
        const actions: Record<string, WorldStick> = { moveForward: { x: 0, y: 1 }, moveBackward: { x: 0, y: -1 }, moveLeft: { x: -1, y: 0 }, moveRight: { x: 1, y: 0 } };
        const vector = actions[event.nativeEvent.actionName];
        if (!vector) return;
        if (pulseTimer.current) clearTimeout(pulseTimer.current);
        apply(vector.x * 36, -vector.y * 36);
        pulseTimer.current = setTimeout(stop, 220);
      }}>
      <View pointerEvents="none" style={[styles.knob, { transform: [{ translateX: knob.x }, { translateY: knob.y }] }]} />
      <Text pointerEvents="none" style={styles.joystickText}>MOVE</Text>
    </View>
  </View>;
}

function WorldCamera({ mode, destination, travelToken, stick, orbit, position, onNearChange, active }: {
  mode: Props["mode"]; destination: WorldDestination; travelToken: number; active: boolean;
  stick: React.MutableRefObject<WorldStick>; orbit: React.MutableRefObject<OrbitInput>;
  position: React.MutableRefObject<WorldPoint>;
  onNearChange: Props["onNearChange"];
}) {
  const { camera, size } = useThree();
  const avatar = useRef<THREE.Group>(null);
  const previousNear = useRef<DistrictId | null>(null);
  const resetCamera = useRef(true);
  const yaw = useRef(Math.PI);
  const desired = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(), []);
  const focus = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    position.current = destinationPosition(destination);
    stick.current = { x: 0, y: 0 };
    resetCamera.current = true;
    orbit.current.zoom = 1;
    const next = mode === "explore" ? nearbyLandmark(position.current) : null;
    previousNear.current = next;
    onNearChange(next);
  }, [destination, travelToken, mode, onNearChange, stick, orbit]);
  useEffect(() => {
    if (!active) {
      previousNear.current = null;
      stick.current = { x: 0, y: 0 };
    }
  }, [active, stick]);

  useFrame((_state, dt) => {
    if (!active) return;
    const elapsed = Math.min(dt, 0.05);
    if (mode === "explore") {
      const before = position.current;
      position.current = moveWalker(before, stick.current, elapsed);
      const dx = position.current.x - before.x;
      const dz = position.current.z - before.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.0001) yaw.current = Math.atan2(dx, dz);
      if (avatar.current) {
        avatar.current.position.set(position.current.x, WORLD_GROUND, position.current.z);
        avatar.current.rotation.y = yaw.current;
      }
      // Fixed heading: turning never makes left/right reverse or circles the camera.
      desired.set(position.current.x, WORLD_GROUND + 4.4, position.current.z + 7.4);
      look.set(position.current.x, WORLD_GROUND + 0.7, position.current.z - 0.9);
      const nextNear = nearbyLandmark(position.current);
      if (nextNear !== previousNear.current) {
        previousNear.current = nextNear;
        onNearChange(nextNear);
      }
    } else {
      const target = destination === "home" ? { x: 0, z: 0 } : WORLD_PADS.find((pad) => pad.id === destination)!;
      focus.set(target.x, 0.5, target.z);
      const aspect = Math.max(0.35, size.width / Math.max(1, size.height));
      const radius = destination === "home" ? 31 : 9.1;
      const distance = (radius / Math.sin(22 * Math.PI / 180)) * Math.max(1, 1 / aspect) * orbit.current.zoom;
      const horizontal = Math.sin(orbit.current.polar) * distance;
      desired.set(focus.x + Math.sin(orbit.current.azimuth) * horizontal,
        focus.y + Math.cos(orbit.current.polar) * distance,
        focus.z + Math.cos(orbit.current.azimuth) * horizontal);
      look.copy(focus);
    }
    // A deliberate cut on mode/travel changes; no fly-through across the sky.
    if (resetCamera.current) {
      camera.position.copy(desired);
      resetCamera.current = false;
    } else camera.position.lerp(desired, 1 - Math.exp(-10 * elapsed));
    camera.lookAt(look);
  });
  if (mode !== "explore") return null;
  return <group ref={avatar} position={[position.current.x, WORLD_GROUND, position.current.z]}>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
      <circleGeometry args={[0.4, 18]} /><meshBasicMaterial color="#274b49" transparent opacity={0.45} depthWrite={false} />
    </mesh>
    <mesh position={[0, 0.55, 0]} scale={[0.8, 1.3, 0.75]}><sphereGeometry args={[0.35, 12, 10]} /><meshStandardMaterial color="#e4bb76" /></mesh>
    <mesh position={[0, 1.12, 0]}><sphereGeometry args={[0.27, 14, 10]} /><meshStandardMaterial color="#f5cead" /></mesh>
    <mesh position={[0, 1.28, -0.04]} scale={[1, 0.6, 1]}><sphereGeometry args={[0.3, 12, 8]} /><meshStandardMaterial color="#30394e" /></mesh>
    <mesh position={[0, 0.67, -0.25]}><boxGeometry args={[0.45, 0.48, 0.2]} /><meshStandardMaterial color="#70b4b0" /></mesh>
    {[-0.15, 0.15].map((x) => <mesh key={x} position={[x, 0.16, 0.04]}><boxGeometry args={[0.2, 0.3, 0.26]} /><meshStandardMaterial color="#263a4c" /></mesh>)}
  </group>;
}

function WorldArt({ unlocked, onLandmarkPress, mode, walker }: Pick<Props, "unlocked" | "onLandmarkPress" | "mode"> & {
  walker: React.MutableRefObject<WorldPoint>;
}) {
  return <group>
    {/* A low-contrast ocean bed provides depth beneath the suspended islands. */}
    <mesh position={[0, -8.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[300, 300]} /><meshStandardMaterial color="#16394a" roughness={0.85} />
    </mesh>
    {WORLD_PADS.map((pad) => <IslandPad key={pad.id} x={pad.x} z={pad.z} radius={pad.radius} color={DISTRICT_COLORS[pad.id]} id={pad.id} />)}
    {WORLD_PADS.filter((pad) => pad.id !== "home").map((pad) => <Bridge key={pad.id} x={pad.x} z={pad.z} />)}
    <CentralSanctuary />
    {LANDMARKS.map((landmark) => {
      const expanded = landmark.id === "science" || unlocked[landmark.id];
      return <SightlineFade key={landmark.id} center={landmark} radius={landmark.radius + 0.4} walker={walker} enabled={mode === "explore"}>
        <group position={[landmark.x, WORLD_GROUND, landmark.z]}
        onClick={(event: any) => { event.stopPropagation?.(); onLandmarkPress(landmark.id); }}>
        <mesh position={[0, 0.07, 0]}><cylinderGeometry args={[2.1, 2.25, 0.14, 32]} /><meshStandardMaterial color={expanded ? "#e9c68a" : "#bcbdad"} /></mesh>
        <mesh position={[0, 0.18, 0]}><cylinderGeometry args={[1.85, 1.95, 0.16, 32]} /><meshStandardMaterial color="#3e6063" /></mesh>
        <group scale={expanded ? 1 : 0.62}>
          {landmark.id === "music" ? <GuitarLandmark /> : landmark.id === "painting" ? <PaintingLandmark /> : landmark.id === "writing" ? <WritingCottage /> : <OrbitLandmark />}
        </group>
        {expanded && landmark.id !== "science" ? <group>
          {[-1, 1].map((side) => <mesh key={side} position={[side * 2.7, 0.45, 0.5]} rotation={[0, side * 0.25, 0]}>
            <boxGeometry args={[0.16, 0.9, 1.3]} /><meshStandardMaterial color="#e6c98f" />
          </mesh>)}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
            <torusGeometry args={[2.65, 0.055, 6, 64]} /><meshStandardMaterial color={GOLD} emissive="#735c2c" emissiveIntensity={0.35} />
          </mesh>
        </group> : null}
      </group></SightlineFade>;
    })}
    {/* Tiny distant islets suggest room to grow without loading a giant world. */}
    {[[-32, -26], [32, 28], [-28, 31]].map(([x, z], index) => <group key={index} position={[x, -1.2, z]}>
      <mesh><cylinderGeometry args={[1.8, 0.8, 2.8, 7]} /><meshStandardMaterial color="#496b72" /></mesh>
      <mesh position={[0, 1.45, 0]}><cylinderGeometry args={[1.7, 1.8, 0.15, 12]} /><meshStandardMaterial color="#6c9b87" /></mesh>
      <Tree x={0} z={0} scale={0.65} color="#80b8ac" y={1.5} />
    </group>)}
  </group>;
}

/** Fade a landmark only while it stands between the fixed follow camera and player. */
function SightlineFade({ center, radius, walker, enabled, children }: {
  center: WorldPoint; radius: number; walker: React.MutableRefObject<WorldPoint>; enabled: boolean; children: React.ReactNode;
}) {
  const group = useRef<THREE.Group>(null);
  const materials = useRef<Array<{ material: THREE.Material; opacity: number; transparent: boolean; depthWrite: boolean }>>([]);
  const fading = useRef(false);
  useEffect(() => {
    const seen = new Set<THREE.Material>();
    group.current?.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (!material || seen.has(material)) continue;
        seen.add(material);
        materials.current.push({ material, opacity: material.opacity, transparent: material.transparent, depthWrite: material.depthWrite });
      }
    });
    fading.current = false;
    return () => {
      for (const original of materials.current) {
        original.material.opacity = original.opacity;
        original.material.transparent = original.transparent;
        original.material.depthWrite = original.depthWrite;
        original.material.needsUpdate = true;
      }
      materials.current = [];
    };
  }, [children]);
  useFrame(({ camera }) => {
    const fade = enabled && obscuresWalker(camera.position, walker.current, center, radius);
    if (fade === fading.current) return;
    fading.current = fade;
    for (const original of materials.current) {
      original.material.opacity = fade ? original.opacity * 0.16 : original.opacity;
      original.material.transparent = fade || original.transparent;
      original.material.depthWrite = fade ? false : original.depthWrite;
      original.material.needsUpdate = true;
    }
  });
  return <group ref={group}>{children}</group>;
}

function IslandPad({ x, z, radius, color, id }: { x: number; z: number; radius: number; color: string; id: WorldDestination }) {
  return <group position={[x, 0, z]}>
    <mesh position={[0, -1.8, 0]}><cylinderGeometry args={[radius * 0.98, radius * 0.57, 4.5, 12]} /><meshStandardMaterial color="#3b6063" flatShading /></mesh>
    <mesh position={[0, 0.45, 0]}><cylinderGeometry args={[radius, radius * 0.99, 1, 40]} /><meshStandardMaterial color="#d1bc8f" /></mesh>
    <mesh position={[0, 0.98, 0]}><cylinderGeometry args={[radius * 0.99, radius, 0.12, 48]} /><meshStandardMaterial color={color} /></mesh>
    <mesh position={[0, 1.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[radius * 0.58, radius * 0.7, 48]} /><meshStandardMaterial color="#d9c8a6" roughness={1} />
    </mesh>
    {[0.65, 1.15, 2.04, 2.65, 3.7, 4.3, 5.27, 5.75].map((angle, index) => {
      const tx = Math.sin(angle) * radius * 0.8;
      const tz = Math.cos(angle) * radius * 0.8;
      return <Tree key={index} x={tx} z={tz} y={WORLD_GROUND} scale={id === "home" ? 1.1 : 0.82 + (index % 3) * 0.13}
        color={id === "music" ? ["#d8a4ae", "#b48ca8", "#e6b2b5"][index % 3] : id === "painting" ? ["#e3b577", "#c7958c", "#bdc48a"][index % 3] : id === "writing" ? "#9babc0" : "#6baf9d"} />;
    })}
    {[0, 1, 2, 3].map((i) => <mesh key={i} position={[Math.sin(i * 1.64 + 0.3) * radius * 0.52, 1.08, Math.cos(i * 1.64 + 0.3) * radius * 0.52]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[0.38, 6]} /><meshStandardMaterial color="#f4dca1" />
    </mesh>)}
  </group>;
}

function Tree({ x, z, y = WORLD_GROUND, scale, color }: { x: number; z: number; y?: number; scale: number; color: string }) {
  return <group position={[x, y, z]} scale={scale}>
    <mesh position={[0, 0.85, 0]}><cylinderGeometry args={[0.12, 0.21, 1.7, 7]} /><meshStandardMaterial color="#806956" /></mesh>
    <mesh position={[0, 1.9, 0]} scale={[1, 1.2, 1]}><icosahedronGeometry args={[0.92, 1]} /><meshStandardMaterial color={color} flatShading /></mesh>
    <mesh position={[0.45, 1.65, 0.05]} scale={[0.7, 0.8, 0.7]}><icosahedronGeometry args={[0.85, 1]} /><meshStandardMaterial color={color} flatShading /></mesh>
  </group>;
}

function Bridge({ x, z }: { x: number; z: number }) {
  const distance = Math.hypot(x, z);
  const start = 8.15;
  const end = distance - 5.9;
  const length = end - start;
  const angle = Math.atan2(x, z);
  const center = (start + end) / 2;
  return <group position={[Math.sin(angle) * center, WORLD_GROUND - 0.08, Math.cos(angle) * center]} rotation={[0, angle, 0]}>
    <mesh><boxGeometry args={[BRIDGE_HALF_WIDTH * 2, 0.18, length]} /><meshStandardMaterial color="#a98463" /></mesh>
    {Array.from({ length: 17 }, (_, index) => <mesh key={index} position={[0, 0.11, -length / 2 + (index + 0.5) * length / 17]}>
      <boxGeometry args={[BRIDGE_HALF_WIDTH * 2, 0.08, length / 17 - 0.035]} /><meshStandardMaterial color={index % 2 ? "#dec399" : "#e9d1a8"} />
    </mesh>)}
    {[-1, 1].map((side) => <group key={side}>
      <mesh position={[side * (BRIDGE_HALF_WIDTH + 0.05), 0.62, 0]}><boxGeometry args={[0.1, 0.1, length]} /><meshStandardMaterial color="#d8b77e" /></mesh>
      {[-0.48, 0, 0.48].map((fraction) => <mesh key={fraction} position={[side * (BRIDGE_HALF_WIDTH + 0.05), 0.38, fraction * length]}>
        <cylinderGeometry args={[0.09, 0.11, 0.83, 8]} /><meshStandardMaterial color="#e8c794" />
      </mesh>)}
    </group>)}
  </group>;
}

function CentralSanctuary() {
  return <group position={[0, WORLD_GROUND, 0]}>
    <mesh position={[0, 0.16, 0]}><cylinderGeometry args={[2.2, 2.4, 0.32, 40]} /><meshStandardMaterial color="#dcc595" /></mesh>
    <mesh position={[0, 0.34, 0]}><cylinderGeometry args={[1.91, 1.91, 0.1, 40]} /><meshStandardMaterial color="#4aa49c" metalness={0.28} roughness={0.22} /></mesh>
    <mesh position={[0, 0.61, 0]}><cylinderGeometry args={[0.64, 0.9, 0.56, 12]} /><meshStandardMaterial color="#9ccbc2" /></mesh>
    <mesh position={[0, 1.5, 0]} rotation={[0, 0.4, 0.3]}><octahedronGeometry args={[0.66, 0]} /><meshStandardMaterial color="#f3d493" emissive="#7c4d24" emissiveIntensity={0.25} metalness={0.25} roughness={0.35} /></mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.4, 0]}><torusGeometry args={[1.97, 0.055, 8, 48]} /><meshStandardMaterial color={GOLD} /></mesh>
    {[-1, 1].map((side) => <group key={side} position={[side * 4, 0, -2.2]} rotation={[0, side * 0.25, 0]}>
      <mesh position={[0, 0.43, 0]}><boxGeometry args={[1.7, 0.15, 0.65]} /><meshStandardMaterial color="#e4c792" /></mesh>
      <mesh position={[0, 0.85, -0.27]}><boxGeometry args={[1.7, 0.7, 0.1]} /><meshStandardMaterial color="#c49a71" /></mesh>
      {[-0.6, 0.6].map((x) => <mesh key={x} position={[x, 0.23, 0]}><boxGeometry args={[0.16, 0.42, 0.5]} /><meshStandardMaterial color="#5f7571" /></mesh>)}
    </group>)}
  </group>;
}

function GuitarLandmark() {
  return <group position={[0, 0.28, 0]} rotation={[0, -0.12, -0.13]}>
    <mesh position={[0, 1.3, 0]} scale={[1, 1.05, 0.34]}><sphereGeometry args={[1.15, 24, 16]} /><meshStandardMaterial color="#daaa69" roughness={0.55} /></mesh>
    <mesh position={[0, 2.32, 0]} scale={[0.8, 0.85, 0.31]}><sphereGeometry args={[1, 22, 14]} /><meshStandardMaterial color="#e3b978" roughness={0.55} /></mesh>
    <mesh position={[0, 1.95, 0.342]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.4, 0.4, 0.035, 28]} /><meshStandardMaterial color="#44372e" /></mesh>
    <mesh position={[0, 3.6, 0.08]}><boxGeometry args={[0.39, 2.75, 0.2]} /><meshStandardMaterial color="#6b4f43" /></mesh>
    <mesh position={[0, 5.08, 0.08]} rotation={[0, 0, 0.08]}><boxGeometry args={[0.58, 0.72, 0.2]} /><meshStandardMaterial color="#d4a161" /></mesh>
    <mesh position={[0, 1.1, 0.37]}><boxGeometry args={[0.77, 0.16, 0.12]} /><meshStandardMaterial color="#5e4839" /></mesh>
    {Array.from({ length: 6 }, (_, index) => <mesh key={index} position={[(index - 2.5) * 0.052, 3, 0.42]}>
      <boxGeometry args={[0.012, 3.9, 0.012]} /><meshStandardMaterial color="#f7edc8" metalness={0.5} roughness={0.4} />
    </mesh>)}
    {Array.from({ length: 10 }, (_, index) => <mesh key={index} position={[0, 2.47 + index * 0.22, 0.19]}>
      <boxGeometry args={[0.4, 0.025, 0.025]} /><meshStandardMaterial color="#d8d6bd" />
    </mesh>)}
    {[-1, 1].flatMap((side) => [0, 1, 2].map((index) => <mesh key={`${side}-${index}`} position={[side * 0.36, 4.85 + index * 0.2, 0.08]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.08, 0.08, 0.18, 10]} /><meshStandardMaterial color={CREAM} />
    </mesh>))}
  </group>;
}

function PaintingLandmark() {
  return <group position={[0, 0.25, 0]} rotation={[0, -0.2, 0]}>
    {[-1, 1].map((side) => <mesh key={side} position={[side * 0.87, 1.9, 0]} rotation={[0, 0, side * -0.12]}>
      <boxGeometry args={[0.17, 3.8, 0.19]} /><meshStandardMaterial color="#a77c55" />
    </mesh>)}
    <mesh position={[0, 2.75, 0.1]}><boxGeometry args={[3.1, 2.65, 0.25]} /><meshStandardMaterial color="#edcf9b" /></mesh>
    <mesh position={[0, 2.75, 0.24]}><boxGeometry args={[2.82, 2.38, 0.055]} /><meshStandardMaterial color="#fff1d9" /></mesh>
    <mesh position={[-0.55, 3.15, 0.29]} rotation={[0, 0, -0.4]} scale={[1, 0.55, 1]}><circleGeometry args={[0.79, 28]} /><meshStandardMaterial color="#7a9dbe" /></mesh>
    <mesh position={[0.58, 2.79, 0.31]} rotation={[0, 0, 0.8]} scale={[0.58, 1, 1]}><circleGeometry args={[1, 28]} /><meshStandardMaterial color="#c07f99" /></mesh>
    <mesh position={[-0.28, 2.25, 0.33]} rotation={[0, 0, 0.45]} scale={[1, 0.36, 1]}><circleGeometry args={[1.1, 28]} /><meshStandardMaterial color="#59aaa1" /></mesh>
    <mesh position={[0.12, 3.31, 0.34]}><circleGeometry args={[0.29, 24]} /><meshStandardMaterial color="#ecc166" /></mesh>
    <mesh position={[0, 1.39, 0.28]}><boxGeometry args={[3.5, 0.2, 0.42]} /><meshStandardMaterial color="#b08a5f" /></mesh>
    {[-1, 0, 1].map((offset) => <mesh key={offset} position={[offset * 0.55, 0.3, 1.2]}>
      <cylinderGeometry args={[0.2, 0.24, 0.55, 12]} /><meshStandardMaterial color={["#c17c98", "#65a6a4", "#e2b66b"][offset + 1]} />
    </mesh>)}
  </group>;
}

function WritingCottage() {
  return <group position={[0, 0.25, 0]}>
    <mesh position={[0, 1.28, 0]}><boxGeometry args={[3.5, 2.55, 2.65]} /><meshStandardMaterial color="#f0ddba" /></mesh>
    <mesh position={[0, 2.98, 0]} rotation={[0, Math.PI / 4, 0]} scale={[1.6, 1, 1.25]}><coneGeometry args={[1.85, 1.8, 4]} /><meshStandardMaterial color="#70839d" /></mesh>
    <mesh position={[0, 0.9, 1.34]}><boxGeometry args={[0.85, 1.75, 0.08]} /><meshStandardMaterial color="#52687a" /></mesh>
    <mesh position={[0, 1.4, 1.395]}><boxGeometry args={[0.54, 0.47, 0.035]} /><meshStandardMaterial color="#f3ce82" emissive="#8b652f" emissiveIntensity={0.25} /></mesh>
    {[-1, 1].map((side) => <group key={side} position={[side * 1.13, 1.44, 1.36]}>
      <mesh><boxGeometry args={[0.65, 0.95, 0.1]} /><meshStandardMaterial color="#69869a" /></mesh>
      <mesh position={[0, 0, 0.07]}><boxGeometry args={[0.48, 0.72, 0.05]} /><meshStandardMaterial color="#f4d6a0" emissive="#66512d" emissiveIntensity={0.15} /></mesh>
      <mesh position={[0, 0, 0.11]}><boxGeometry args={[0.045, 0.72, 0.04]} /><meshStandardMaterial color="#7a8584" /></mesh>
    </group>)}
    <mesh position={[0, 0.07, 1.68]}><boxGeometry args={[1.3, 0.14, 0.5]} /><meshStandardMaterial color="#b3b5a6" /></mesh>
    <group position={[2.3, 0.25, 0.3]} rotation={[0, 0.2, 0.13]}>
      {[0, 1, 2].map((index) => <mesh key={index} position={[0, index * 0.22, 0]} rotation={[0, index * 0.15, 0]}><boxGeometry args={[0.9, 0.18, 0.65]} /><meshStandardMaterial color={["#c18d82", "#e4bf74", "#779ea3"][index]} /></mesh>)}
    </group>
  </group>;
}

function OrbitLandmark() {
  const orbiter = useRef<THREE.Group>(null);
  useFrame((_state, delta) => { if (orbiter.current) orbiter.current.rotation.y += Math.min(delta, 0.05) * 0.26; });
  return <group position={[0, 0.25, 0]}>
    <mesh position={[0, 0.85, 0]}><cylinderGeometry args={[1.2, 1.5, 1.7, 20]} /><meshStandardMaterial color="#d6c9a8" /></mesh>
    <mesh position={[0, 1.82, 0]}><sphereGeometry args={[1.23, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#708fa2" metalness={0.2} roughness={0.5} /></mesh>
    <mesh position={[0, 3.6, 0]}><sphereGeometry args={[0.45, 20, 14]} /><meshStandardMaterial color="#f4ce73" emissive="#c38b35" emissiveIntensity={0.4} /></mesh>
    <group ref={orbiter} position={[0, 3.6, 0]} rotation={[0.3, 0, 0.3]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[1.66, 0.025, 6, 64]} /><meshStandardMaterial color="#f7e4b5" /></mesh>
      <mesh position={[1.66, 0, 0]}><sphereGeometry args={[0.2, 12, 10]} /><meshStandardMaterial color="#6dd0c3" /></mesh>
    </group>
    <mesh position={[0, 0.74, 1.34]}><boxGeometry args={[0.55, 1.2, 0.08]} /><meshStandardMaterial color="#48727d" /></mesh>
  </group>;
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 220, width: "100%", overflow: "hidden", backgroundColor: "#102638" },
  zoom: { position: "absolute", right: 12, bottom: 14, gap: 5 },
  zoomButton: { width: 45, height: 44, borderRadius: 13, backgroundColor: "rgba(8,25,39,.88)", borderColor: "#48616a", borderWidth: 1, alignItems: "center", justifyContent: "center" },
  zoomText: { color: "#ffedc8", fontSize: 25 },
  resetText: { color: "#ffedc8", fontSize: 10, fontWeight: "600" },
  walkControls: { position: "absolute", bottom: 16, left: 16, right: 16, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  joystick: { width: 110, height: 110, borderRadius: 55, backgroundColor: "rgba(8,25,39,.8)", borderWidth: 1.5, borderColor: "#d4b776", justifyContent: "center", alignItems: "center" },
  knob: { width: 43, height: 43, borderRadius: 22, backgroundColor: GOLD, borderColor: "#fce3af", borderWidth: 2 },
  joystickText: { position: "absolute", bottom: 9, color: "#dfc79c", fontSize: 8, letterSpacing: 2 },
  failure: { flex: 1, padding: 24, alignItems: "center", justifyContent: "center", gap: 14 },
  failureTitle: { color: CREAM, fontSize: 18, fontWeight: "700" },
  failureText: { color: "#c0d4dd", fontSize: 14, lineHeight: 20, textAlign: "center", maxWidth: 320 },
  retry: { paddingVertical: 13, paddingHorizontal: 22, borderRadius: 15, backgroundColor: GOLD },
  retryText: { color: "#142c3c", fontSize: 15, fontWeight: "700" },
});
