import React, { useMemo, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector, type GestureTouchEvent } from "react-native-gesture-handler";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Defs, G, Line, LinearGradient as Ramp, Path, Rect, Stop } from "react-native-svg";
import { KEY_NOTES } from "../../app/_lib/discoveryLabs";
import {
  BLACK_HEIGHT, BLACK_KEYS, BLACK_WIDTH, WHITE_KEYS, keyAt, strumAcross, type GuitarString,
} from "../../app/_lib/harmonyAudio";

export const noteName = (midi: number) => KEY_NOTES[midi % 12].slice(0, -1) + (Math.floor(midi / 12) - 1);
type Playing = {
  active: readonly number[];
  play: (notes: number[], gapMs?: number) => void;
};

/**
 * One hit plane above the accessible buttons. Track each finger independently
 * instead of passing a single responder between adjacent keys on iOS.
 */
function TouchPlane({ guitar, onHits }: { guitar: boolean; onHits: (hits: number[]) => void }) {
  const size = useRef({ width: 0, height: 0 });
  const handler = useRef(onHits);
  handler.current = onHits;
  const gesture = useMemo(() => {
    const held = new Map<number, number>();
    const track = (event: GestureTouchEvent) => {
      const { width, height } = size.current;
      if (!width || !height) return;
      const hits: number[] = [];
      for (const touch of event.changedTouches) {
        const x = touch.x / width;
        const y = touch.y / height;
        const next = guitar ? Math.min(5, Math.max(0, Math.floor(x * 6))) : keyAt(x, y);
        const last = held.get(touch.id);
        if (next === null) {
          held.delete(touch.id);
          continue;
        }
        if (last !== next) {
          hits.push(...(guitar ? strumAcross(last, next) : [next]));
          held.set(touch.id, next);
        }
      }
      if (hits.length) handler.current([...new Set(hits)]);
    };
    return Gesture.Pan().minDistance(0).runOnJS(true)
      .onTouchesDown(track).onTouchesMove(track)
      .onTouchesUp(e => e.changedTouches.forEach(t => held.delete(t.id)))
      .onTouchesCancelled(() => held.clear())
      .onFinalize(() => held.clear());
  }, [guitar]);
  return <GestureDetector gesture={gesture} touchAction="none">
    <View style={StyleSheet.absoluteFill} accessible={false} collapsable={false}
      onLayout={e => { size.current = e.nativeEvent.layout; }} />
  </GestureDetector>;
}

export function Piano({ notes, active, play }: Playing & { notes: readonly number[] }) {
  function key(n: number, between?: number) {
    const black = between !== undefined;
    const sounding = active.includes(n + 60);
    const chord = notes.includes(n);
    const colors: [string, string, string] = sounding ? ["#248F90", "#94FFF4", "#55D5C7"]
      : chord ? ["#936120", "#FFE3A1", "#FFC452"]
      : black ? ["#080D11", "#3D424F", "#12171F"] : ["#B1B8C8", "#FAF8F2", "#FFFDF5"];
    return <Pressable key={n} testID={"harmony-key-" + n} accessibilityRole="button"
      accessibilityLabel={"Play " + KEY_NOTES[n] + (chord ? ", chord tone" : "")}
      onPress={() => play([n + 60])}
      style={[styles.key, black ? {
        position: "absolute", width: `${BLACK_WIDTH * 100}%`,
        height: `${BLACK_HEIGHT * 100}%`, left: `${100 * (between / WHITE_KEYS.length - BLACK_WIDTH / 2)}%`,
      } : { flex: 1 }, {
        borderBottomWidth: sounding ? 2 : 7,
        borderBottomColor: black ? "#07090E" : sounding ? "#21787F" : chord ? "#B57724" : "#A6A7AC",
      }]}>
      <LinearGradient colors={colors} style={styles.keyFace}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{
          color: black && !sounding && !chord ? "#FFFFFF" : "#161C23",
          fontWeight: "800", fontSize: black ? 11 : 13,
        }}>{KEY_NOTES[n]}</Text>
      </LinearGradient>
    </Pressable>;
  }
  return <View style={styles.piano}>
    {WHITE_KEYS.map(n => key(n))}
    {BLACK_KEYS.map(k => key(k.key, k.between))}
    <TouchPlane guitar={false} onHits={keys => play(keys.map(k => k + 60))} />
  </View>;
}

export function Guitar({ strings, third, active, play }: Playing & { strings: GuitarString[]; third: number | null }) {
  // Zoom in on four frets. The nut end is at the top, bass string on the left.
  const fretted = strings.filter(s => s.fret > 0);
  const firstFret = fretted.length ? Math.min(...fretted.map(s => s.fret)) : 1;
  const hit = (indices: number[]) => {
    const pitches = indices.map(i => strings[i].midi).filter((m): m is number => m !== null);
    if (pitches.length) play(pitches, 22);
  };
  return <View style={styles.guitar}>
    <Svg width="100%" height={192} viewBox="0 0 300 192" preserveAspectRatio="none" accessible={false}>
      <Defs>
        <Ramp id="teal" x1="0%" y1="0%" x2="100%" y2="60%">
          <Stop offset="0" stopColor="#0A1F2E" /><Stop offset="0.4" stopColor="#08A1AC" />
          <Stop offset="0.7" stopColor="#004555" /><Stop offset="1" stopColor="#38BDCC" />
        </Ramp>
        <Ramp id="rosewood" x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0" stopColor="#230E0C" /><Stop offset="0.3" stopColor="#6C3521" />
          <Stop offset="0.7" stopColor="#3F201B" /><Stop offset="1" stopColor="#1D0F13" />
        </Ramp>
        <Ramp id="steel" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor="#614634" /><Stop offset="0.4" stopColor="#FFF4DA" />
          <Stop offset="1" stopColor="#876449" />
        </Ramp>
      </Defs>
      <Rect width={300} height={192} fill="url(#teal)" />
      <Path d="M-8 192 Q4 156 32 122 L253 114 Q296 122 304 195Z" fill="#F2CA92" stroke="#704328" strokeWidth={3} />
      <Rect x={6} y={-6} width={288} height={139} rx={9} fill="url(#rosewood)" stroke="#CA915E" strokeWidth={2} />
      {Array.from({ length: 38 }, (_, i) => <Path key={i} d={`M${i * 7.5 + 10} 0 q${i % 4 - 3} 45 0 128`}
        stroke={i % 2 ? "#A06039" : "#1F1010"} strokeOpacity={0.3} fill="none" />)}
      {[0, 1, 2, 3].map(i => <G key={i}>
        {[3, 5, 7, 9].includes(i + firstFret) && <Circle cx={150} cy={i * 32 + 16} r={6} fill="#F8E2B9" />}
        <Rect x={7} y={i * 32 + 29} width={286} height={4} fill="url(#steel)" />
      </G>)}
      <Rect x={11} y={147} width={278} height={35} rx={15} fill="#80512F" />
      <Rect x={11} y={143} width={278} height={35} rx={15} fill="#FFE6B9" stroke="#D7AB72" strokeWidth={2} />
      {strings.map(({ fret, midi }, i) => {
        const x = 25 + 50 * i;
        const y = (fret - firstFret) * 32 + 15;
        const sounding = midi != null && active.includes(midi);
        return <G key={i}>
          <Circle cx={x} cy={160} r={7.5} fill="url(#steel)" stroke="#613D23" />
          <Line x1={x+2} x2={x+2} y1={0} y2={192} stroke="#170F0E" strokeWidth={5 - i * 0.54} strokeOpacity={0.6} />
          <Line x1={x} x2={x} y1={0} y2={192} stroke={sounding ? "#51FFF1" : i < 3 ? "#F0C488" : "#E6E5EA"}
            strokeWidth={sounding ? 5 : 3.4 - i * 0.45} />
          {fret > 0 && midi != null && <Circle cx={x} cy={y} r={11}
            fill={sounding ? "#55F5E3" : midi % 12 === third ? "#FFBD48" : "#FFF3D9"} stroke="#482511" strokeWidth={2} />}
        </G>;
      })}
    </Svg>
    <View style={{ flexDirection: "row" }}>
      {strings.map(({ midi, fret }, i) => {
        const sounding = midi != null && active.includes(midi);
        return <Pressable key={i} style={[styles.string, sounding && { backgroundColor: "#176469" }]}
          testID={"harmony-string-" + (midi == null ? "muted" : noteName(midi))}
          accessibilityRole="button" disabled={midi == null}
          accessibilityLabel={`String ${6 - i}, ${midi == null ? "muted" : noteName(midi) + (fret ? ", fret " + fret : ", open")}`}
          onPress={() => hit([i])}>
          <Text style={{ color: midi != null && midi % 12 === third ? "#FFD172" : "#EDF6FA", fontWeight: "800" }}>
            {midi == null ? "×" : noteName(midi)}
          </Text>
          <Text style={{ color: "#D6DFE7", fontSize: 12 }}>{fret < 0 ? "Rest" : fret || "Open"}</Text>
        </Pressable>;
      })}
    </View>
    <TouchPlane guitar onHits={hit} />
  </View>;
}

const styles = StyleSheet.create({
  guitar: { backgroundColor: "#111C27", borderRadius: 12, overflow: "hidden" },
  string: { flex: 1, minHeight: 46, alignItems: "center", justifyContent: "center" },
  piano: { height: 156, flexDirection: "row", borderRadius: 7, overflow: "hidden", backgroundColor: "#12171F" },
  key: { borderWidth: 1, borderColor: "#303541", borderBottomLeftRadius: 5, borderBottomRightRadius: 5, overflow: "hidden" },
  keyFace: { flex: 1, alignItems: "center", justifyContent: "flex-end", paddingBottom: 6 },
});
