import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from "react-native-svg";

type Props = {
  interactive: boolean;
  accent: string;
  textColor: string;
  onMove?: (position: number) => void;
};

// The rabbit and wall are parallel. Project every point from the fixed lamp
// through the cutout, including the guide rays at its ear and foot.
const WIDTH = 380, HEIGHT = 264, LIGHT = 44, WALL = 320, CENTER = 128;
const MIN = 0.30, MAX = 0.76, START = 0.65;
const SPAN = WALL - LIGHT, FORESHORTEN = 0.72;
const RABBIT = "M-10 -29 C-16 -29 -14 -16 -11 -10 C-20 -5 -19 6 -10 9 Q-14 10 -14 15 Q-14 19 -11 18 Q-12 21 -10 23 C-16 27 -12 29 -8 29 Q-4 29 -3 27 Q0 28 3 27 Q4 29 8 29 C12 29 16 27 10 23 Q12 22 12 20 C22 21 21 11 14 13 Q13 11 10 9 C19 6 20 -5 11 -10 C14 -16 16 -29 10 -29 Q5 -29 3 -13 Q0 -14 -3 -13 Q-5 -29 -10 -29Z";
const panY = Platform.OS === "web" ? ({ touchAction: "pan-y" } as ViewStyle) : undefined;

export default function ShadowLab({ interactive, accent, textColor, onMove }: Props) {
  const uid = useId().replace(/[^a-z0-9]/gi, "");
  const [width, setWidth] = useState(320);
  const [position, setPosition] = useState(START);
  const current = useRef(START);
  const origin = useRef(START);
  const notify = useRef(onMove);
  useEffect(() => { notify.current = onMove; }, [onMove]);
  const bunny = LIGHT + SPAN * position;
  const scale = 1 / position;
  const topX = WALL - 10 * FORESHORTEN * scale;
  const bottomX = WALL - 8 * FORESHORTEN * scale;
  const top = CENTER - 29 * scale, bottom = CENTER + 29 * scale;
  const label = "Shadow height is " + scale.toFixed(2) + " times the bunny’s height.";

  const move = useCallback((value: number) => {
    const next = Math.max(MIN, Math.min(MAX, Math.round(value * 100) / 100));
    if (current.current === next) return;
    current.current = next;
    setPosition(next);
    notify.current?.(next);
  }, []);

  const drag = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 3 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: () => { origin.current = current.current; },
    onPanResponderMove: (_, g) => move(origin.current + g.dx * WIDTH / (width * SPAN)),
  }), [move, width]);

  return (
    <View style={styles.root}>
      {interactive && <Text style={[styles.hint, { color: textColor }]}>Drag the bunny toward the lamp or the wall.</Text>}
      <View
        onLayout={e => { if (e.nativeEvent.layout.width > 0) setWidth(e.nativeEvent.layout.width); }}
        style={[styles.scene, interactive && panY]}
        {...(interactive ? drag.panHandlers : {})}
        accessible
        accessibilityRole={interactive ? "adjustable" : "image"}
        accessibilityLabel="A lamp shines past a bunny cutout onto a wall."
        accessibilityValue={interactive ? {
          min: MIN * 100, max: MAX * 100, now: Math.round(position * 100),
          text: Math.round(position * 100) + "% of the way to the wall. " + label,
        } : undefined}
        accessibilityActions={interactive ? [{ name: "increment" }, { name: "decrement" }] : undefined}
        onAccessibilityAction={interactive ? e => move(current.current + (e.nativeEvent.actionName === "increment" ? 0.05 : -0.05)) : undefined}
      >
        <View pointerEvents="none">
          <Svg width="100%" height={width * HEIGHT / WIDTH} viewBox="0 0 380 264">
            <Defs>
              <LinearGradient id={uid + "beam"} x1="0%" x2="100%" y1="0%" y2="0%">
                <Stop offset="0" stopColor="#FFD17B" stopOpacity={0.55} />
                <Stop offset="1" stopColor="#FFD17B" stopOpacity={0.12} />
              </LinearGradient>
              <LinearGradient id={uid + "screen"} x1="0%" x2="0%" y1="0%" y2="100%">
                <Stop offset="0" stopColor="#E9BC7F" />
                <Stop offset="0.48" stopColor="#FFF5CC" />
                <Stop offset="1" stopColor="#E9BC7F" />
              </LinearGradient>
            </Defs>
            <Rect width={WIDTH} height={HEIGHT} fill="#0D1C31" rx={15} />
            <Path d="M44 128 L320 22 V234 Z" fill={`url(#${uid}beam)`} />
            <Path d={`M${bunny - 10 * FORESHORTEN} 99 L${topX} ${top} L${bottomX} ${bottom} L${bunny - 8 * FORESHORTEN} 157Z`} fill="#0D1C31" opacity={0.65} />
            <Rect x={270} y={22} width={100} height={212} rx={8} fill={`url(#${uid}screen)`} />
            <Path d={RABBIT} fill="#302B3A" transform={`translate(${WALL} ${CENTER}) scale(${FORESHORTEN * scale} ${scale})`} />
            <G stroke="#FFBB58" strokeWidth={1.6} fill="none">
              <Line x1={LIGHT} y1={CENTER} x2={topX} y2={top} />
              <Line x1={LIGHT} y1={CENTER} x2={bottomX} y2={bottom} />
            </G>
            <Path d="M24 139 V207 M11 208 H37" stroke="#81A4C6" strokeWidth={5} strokeLinecap="round" />
            <Path d="M8 119 H21 L39 111 V145 L21 137 H8 Z" fill="#5693C5" />
            <Rect x={34} y={110} width={6} height={36} rx={3} fill="#ACD0E8" />
            <Circle cx={LIGHT} cy={CENTER} r={21} fill="#FFD364" opacity={0.16} />
            <Circle cx={LIGHT} cy={CENTER} r={11} fill="#FFD364" opacity={0.4} />
            <Circle cx={LIGHT} cy={CENTER} r={6} fill="#FFFADD" />
            <G transform={`translate(${bunny} ${CENTER}) scale(${FORESHORTEN} 1)`}>
              <Path d={RABBIT} fill="#73F2DE" stroke="#142C3C" strokeWidth={1.3} />
              <Path d="M-10 -24 L-7 -15 M10 -24 L7 -15" stroke="#E88F9D" strokeWidth={3.7} strokeLinecap="round" />
              <Circle cx={-7} cy={-3} r={2.1} fill="#152842" />
              <Circle cx={7} cy={-3} r={2.1} fill="#152842" />
              <Path d="M-3 1 Q-1 5 0 1 Q1 5 3 1" stroke="#152842" strokeWidth={1.3} fill="none" />
              <Ellipse cx={0} cy={17} rx={6.5} ry={7} fill="#C8FFF6" />
            </G>
            {interactive && (
              <G>
                <Line x1={LIGHT + SPAN * MIN} y1={206} x2={LIGHT + SPAN * MAX} y2={206} stroke="#668398" strokeWidth={3} strokeLinecap="round" />
                <Line x1={bunny} y1={163} x2={bunny} y2={196} stroke="#75F2DE" strokeDasharray="3 4" />
                <Circle cx={bunny} cy={206} r={10} fill="#75F2DE" />
                <Path d={`M${bunny - 1} 202 l-4 4 4 4 M${bunny + 1} 202 l4 4 -4 4`} fill="none" stroke="#102339" strokeWidth={1.8} />
              </G>
            )}
            <SvgText x={37} y={36} fill="#FFE4AA" fontSize={16} textAnchor="middle">Lamp</SvgText>
            <SvgText x={320} y={254} fill="#FFE4AA" fontSize={16} textAnchor="middle">Wall</SvgText>
          </Svg>
        </View>
      </View>
      {interactive && (
        <>
          <Text style={[styles.hint, { color: textColor }]} accessibilityLiveRegion="polite">{label}</Text>
          <View style={styles.actions}>
            {([-1, 1] as const).map(direction => {
              const disabled = direction < 0 ? position <= MIN : position >= MAX;
              return (
                <Pressable
                  key={direction}
                  accessibilityRole="button"
                  accessibilityState={{ disabled }}
                  disabled={disabled}
                  onPress={() => move(current.current + direction * 0.05)}
                  style={({ pressed }) => [styles.button, { borderColor: accent, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 }]}
                >
                  <Text style={[styles.action, { color: textColor }]}>{direction < 0 ? "Toward lamp" : "Toward wall"}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: "100%", alignSelf: "center", maxWidth: 540, gap: 10 },
  scene: { width: "100%" },
  hint: { fontSize: 15, textAlign: "center" },
  actions: { flexDirection: "row", gap: 10 },
  button: { flex: 1, minHeight: 46, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 12, padding: 8 },
  action: { fontWeight: "600", fontSize: 15, textAlign: "center" },
});
