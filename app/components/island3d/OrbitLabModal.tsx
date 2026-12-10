import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import {
  DRAG_HINTS,
  advanceOrbit,
  dragHint,
  pixelRadiusFor,
  radiusFromPointer,
  stepRadius,
  type DragHint,
} from "../../_lib/islandOrbitMath";

type Props = {
  visible: boolean;
  onClose: () => void;
};

const STAGE_HEIGHT = 280;

/**
 * Direct-manipulation orbit toy. One star, one planet, no scores.
 * A finger sets the distance; the ring and speed follow Kepler's r^-1.5 rule.
 */
export default function OrbitLabModal({ visible, onClose }: Props) {
  const [radius, setRadius] = useState(1.35);
  const [dragging, setDragging] = useState(false);
  const [hint, setHint] = useState<DragHint>("steady");
  const [size, setSize] = useState({ width: 320, height: STAGE_HEIGHT });
  const [frame, setFrame] = useState(0);
  const radiusRef = useRef(radius);
  const angleRef = useRef(0.4);
  const grantRadius = useRef(radius);
  const layout = useRef(size);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  radiusRef.current = radius;
  layout.current = size;

  useEffect(() => {
    return () => {
      if (hintTimer.current) clearTimeout(hintTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    let last = 0;
    let running = AppState.currentState === "active";

    const tick = (now: number) => {
      if (!running) return;
      raf = requestAnimationFrame(tick);
      if (last === 0) {
        last = now;
        return;
      }
      const elapsed = now - last;
      if (elapsed < 32) return;
      const dt = Math.min(0.05, elapsed / 1000);
      last = now;
      const next = advanceOrbit(radiusRef.current, angleRef.current, dt);
      angleRef.current = next.angle;
      setFrame((value) => (value + 1) % 100000);
    };

    const sub = AppState.addEventListener("change", (state) => {
      const active = state === "active";
      if (active && !running) {
        running = true;
        last = 0;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(tick);
        return;
      }
      if (!active) {
        running = false;
        cancelAnimationFrame(raf);
      }
    });

    raf = requestAnimationFrame(tick);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      sub.remove();
    };
  }, [visible]);

  const applyPointer = (x: number, y: number) => {
    const next = radiusFromPointer({
      x,
      y,
      width: layout.current.width,
      height: layout.current.height,
    });
    radiusRef.current = next;
    setRadius(next);
    setHint(dragHint(grantRadius.current, next));
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          grantRadius.current = radiusRef.current;
          setDragging(true);
          applyPointer(event.nativeEvent.locationX, event.nativeEvent.locationY);
        },
        onPanResponderMove: (event) => {
          applyPointer(event.nativeEvent.locationX, event.nativeEvent.locationY);
        },
        onPanResponderRelease: () => setDragging(false),
        onPanResponderTerminate: () => setDragging(false),
      }),
    []
  );

  const paintedAngle = frame >= 0 ? angleRef.current : 0;
  const sample = advanceOrbit(radius, paintedAngle, 0);
  const pix = pixelRadiusFor(size.width, size.height, sample.radius);
  const cx = size.width / 2;
  const cy = size.height / 2;
  const px = cx + Math.cos(sample.angle) * pix;
  const py = cy - Math.sin(sample.angle) * pix;
  const trail = trailPath(cx, cy, pix, sample.angle, sample.angularSpeed);

  const nudge = (direction: "closer" | "farther") => {
    const next = stepRadius(radiusRef.current, direction);
    radiusRef.current = next;
    setRadius(next);
    setHint(direction);
    setDragging(true);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setDragging(false), 900);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            Orbit Lab
          </Text>
          <Text style={styles.body}>
            Drag the planet closer to the star or farther away. The ring shows the path.
          </Text>
          <View
            {...pan.panHandlers}
            accessibilityRole="adjustable"
            accessibilityLabel="Planet orbit. Drag toward the star to move closer and speed up. Drag away to move farther and slow down."
            accessibilityHint="You can also use the Closer and Farther buttons."
            onLayout={(event) => {
              const { width, height } = event.nativeEvent.layout;
              if (width > 0 && height > 0) {
                const next = { width, height };
                layout.current = next;
                setSize(next);
              }
            }}
            style={styles.stage}
          >
            <Svg width="100%" height="100%" viewBox={`0 0 ${Math.max(1, size.width)} ${Math.max(1, size.height)}`}>
              <Circle cx={cx} cy={cy} r={pix} stroke="#77cbbd" strokeWidth={2.5} fill="none" />
              <Path d={trail} stroke="#b9e6ff" strokeWidth={3} fill="none" strokeLinecap="round" />
              <Circle cx={cx} cy={cy} r={18} fill="#f6d66f" fillOpacity={0.2} />
              <Circle cx={cx} cy={cy} r={11} fill="#ffd377" />
              <Circle cx={px} cy={py} r={7} fill="#77cbbd" />
            </Svg>
            {dragging ? (
              <View pointerEvents="none" style={styles.hintPill}>
                <Text style={styles.hintText}>{DRAG_HINTS[hint]}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Move the planet closer"
              onPress={() => nudge("closer")}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Closer</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Move the planet farther"
              onPress={() => nudge("farther")}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Farther</Text>
            </Pressable>
          </View>
          <Text style={styles.note}>
            A play model of a round orbit. Real planets are tiny next to their stars, and most orbits are a little oval.
          </Text>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.back}>
            <Text style={styles.backText}>Back to the island</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function trailPath(
  cx: number,
  cy: number,
  pix: number,
  angle: number,
  angularSpeed: number
): string {
  const span = Math.min(Math.PI * 1.15, Math.max(0.35, angularSpeed * 0.85));
  const steps = 14;
  let d = "";
  for (let i = 0; i <= steps; i += 1) {
    const a = angle - span * (1 - i / steps);
    const x = cx + Math.cos(a) * pix;
    const y = cy - Math.sin(a) * pix;
    d += `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)} `;
  }
  return d;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(2,6,23,0.72)",
    justifyContent: "center",
    padding: 18,
  },
  card: {
    borderRadius: 22,
    backgroundColor: "#102033",
    borderWidth: 1,
    borderColor: "rgba(246,214,111,0.35)",
    padding: 16,
    gap: 10,
  },
  title: {
    color: "#fff7df",
    fontSize: 22,
    fontWeight: "800",
  },
  body: {
    color: "#d7e4f2",
    fontSize: 15,
    lineHeight: 21,
  },
  stage: {
    height: STAGE_HEIGHT,
    borderRadius: 16,
    backgroundColor: "#182638",
    overflow: "hidden",
  },
  hintPill: {
    position: "absolute",
    top: 12,
    left: 12,
    right: 12,
    borderRadius: 999,
    backgroundColor: "rgba(8,14,28,0.88)",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  hintText: {
    color: "#fff7df",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    gap: 8,
  },
  button: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(119,203,189,0.7)",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#143044",
  },
  buttonText: {
    color: "#e7fff8",
    fontSize: 16,
    fontWeight: "700",
  },
  note: {
    color: "#b7c6d6",
    fontSize: 13,
    lineHeight: 18,
  },
  back: {
    minHeight: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f6d66f",
  },
  backText: {
    color: "#2a2110",
    fontSize: 16,
    fontWeight: "800",
  },
});
