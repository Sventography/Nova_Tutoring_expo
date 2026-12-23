import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import {
  FRET_COUNT,
  STRING_COUNT,
  STRING_LABELS,
  STRING_SPOKEN,
  barreSpan,
  midiAt,
  noteLabel,
} from "../_lib/guitarNeck";

export const ROW_H = 42;
const NAME_W = 26;
const GUTTER_W = 18;
const MARKERS = new Set([3, 5, 7, 9]);

export type PluckList = Array<(() => void) | null>;

type FretCellProps = {
  stringIndex: number;
  fret: number;
  highlighted: boolean;
  selected: boolean;
  dotted: boolean;
  accessible: boolean;
  label: string;
  accent: string;
  onTapFret: (stringIndex: number, fret: number) => void;
};

const FretCell = memo(function FretCell({
  stringIndex,
  fret,
  highlighted,
  selected,
  dotted,
  accessible,
  label,
  accent,
  onTapFret,
}: FretCellProps) {
  const backgroundColor = selected
    ? "rgba(255, 224, 138, 0.78)"
    : highlighted
      ? "rgba(245, 199, 106, 0.4)"
      : "transparent";
  return (
    <Pressable
      testID={"guitar-fret-" + stringIndex + "-" + fret}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected ? { selected: true } : undefined}
      accessible={accessible}
      onPress={() => onTapFret(stringIndex, fret)}
      style={[
        styles.cell,
        {
          backgroundColor,
          borderLeftWidth: fret === 0 ? 8 : 0,
        },
      ]}
    >
      {dotted ? (
        <View testID={"guitar-dot-" + stringIndex} style={[styles.dot, { backgroundColor: accent }]} />
      ) : null}
    </Pressable>
  );
});

function GuitarString({
  index,
  pluckRef,
  reduceMotion,
}: {
  index: number;
  pluckRef: RefObject<PluckList | null>;
  reduceMotion: boolean;
}) {
  const wobble = useSharedValue(0);
  useEffect(() => {
    const list = pluckRef.current;
    if (!list) return;
    list[index] = () => {
      const amp = reduceMotion ? 1.4 : 4.4 - index * 0.32;
      wobble.value = withSequence(
        withTiming(amp, { duration: reduceMotion ? 40 : 26 }),
        withTiming(reduceMotion ? 0 : -amp * 0.68, { duration: reduceMotion ? 50 : 34 }),
        withTiming(reduceMotion ? 0 : amp * 0.4, { duration: reduceMotion ? 1 : 40 }),
        withTiming(reduceMotion ? 0 : -amp * 0.18, { duration: reduceMotion ? 1 : 46 }),
        withTiming(0, { duration: reduceMotion ? 1 : 64 }),
      );
    };
    return () => {
      if (pluckRef.current) pluckRef.current[index] = null;
    };
  }, [index, pluckRef, reduceMotion, wobble]);
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateY: wobble.value }],
  }));
  const thickness = 3.1 - index * 0.32;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.string,
        animated,
        {
          height: thickness,
          top: ROW_H / 2 - thickness / 2,
          backgroundColor: index < 3 ? "#e2b15c" : "#f4f1ea",
        },
      ]}
    />
  );
}

type BoardProps = {
  shape: readonly number[] | null;
  hideNames: boolean;
  notesMode: boolean;
  selectedString: number;
  selectedFret: number;
  highlightPc: number | null;
  accent: string;
  reduceMotion: boolean;
  pluckRef: RefObject<PluckList | null>;
  onTapFret: (stringIndex: number, fret: number) => void;
  onStrumStart: () => void;
  onStrumEnd: () => void;
  onCrossRange: (from: number, to: number) => void;
};

function cellCopy(stringIndex: number, fret: number, dotted: boolean, open: boolean, muted: boolean, hideNames: boolean): string {
  const spoken = STRING_SPOKEN[stringIndex] + " string";
  if (hideNames) return spoken;
  if (muted) return spoken + ", rests in this chord";
  if (open && fret === 0) return spoken + ", open, " + noteLabel(midiAt(stringIndex, 0));
  if (dotted) return spoken + ", finger on fret " + fret + ", " + noteLabel(midiAt(stringIndex, fret));
  const place = fret === 0 ? "open" : "fret " + fret;
  return spoken + ", " + place + ", " + noteLabel(midiAt(stringIndex, fret));
}

export default function GuitarFretboard({
  shape,
  hideNames,
  notesMode,
  selectedString,
  selectedFret,
  highlightPc,
  accent,
  reduceMotion,
  pluckRef,
  onTapFret,
  onStrumStart,
  onStrumEnd,
  onCrossRange,
}: BoardProps) {
  const [trackW, setTrackW] = useState(0);
  const last = useSharedValue(-1);
  const started = useSharedValue(0);
  const strumOn = useSharedValue(!notesMode);
  const startRef = useRef(onStrumStart);
  const endRef = useRef(onStrumEnd);
  const crossRef = useRef(onCrossRange);
  startRef.current = onStrumStart;
  endRef.current = onStrumEnd;
  crossRef.current = onCrossRange;
  const stableStart = useCallback(() => startRef.current(), []);
  const stableEnd = useCallback(() => endRef.current(), []);
  const stableCross = useCallback((from: number, to: number) => crossRef.current(from, to), []);
  useEffect(() => {
    strumOn.value = !notesMode;
  }, [notesMode, strumOn]);

  const gesture = useMemo(() => {
    const stringAt = (y: number) => {
      "worklet";
      const index = Math.floor(y / ROW_H);
      if (index < 0) return 0;
      if (index > STRING_COUNT - 1) return STRING_COUNT - 1;
      return index;
    };
    return Gesture.Pan()
      .maxPointers(1)
      .minDistance(10)
      .onStart((event) => {
        if (!strumOn.value) return;
        const index = stringAt(event.y);
        started.value = 1;
        last.value = index;
        runOnJS(stableStart)();
        runOnJS(stableCross)(index, index);
      })
      .onUpdate((event) => {
        if (!started.value) return;
        const index = stringAt(event.y);
        const previous = last.value;
        if (index === previous) return;
        last.value = index;
        runOnJS(stableCross)(previous, index);
      })
      .onFinalize(() => {
        if (!started.value) return;
        started.value = 0;
        last.value = -1;
        runOnJS(stableEnd)();
      });
  }, [last, stableCross, stableEnd, stableStart, started, strumOn]);

  const barre = shape ? barreSpan(shape) : null;
  const cellW = trackW > 0 ? trackW / (FRET_COUNT + 1) : 0;
  const frets = Array.from({ length: FRET_COUNT + 1 }, (_, fret) => fret);

  return (
    <View testID="guitar-neck" accessibilityLabel="Guitar neck" accessibilityHint="Swipe across the strings to strum. Tap a fret or open string to play that note." style={styles.wood}>
      <View style={styles.headstock} accessibilityLabel="Headstock, standard tuning E A D G B E">
        <Text style={styles.headstockTitle}>E A D G B E</Text>
        <View style={styles.pegs}>
          {STRING_LABELS.map((label, index) => (
            <View key={label + index} style={styles.peg}>
              <View style={styles.pegDot} />
              <Text style={styles.pegLabel}>{label}</Text>
            </View>
          ))}
        </View>
      </View>
      <GestureDetector gesture={gesture}>
        <View collapsable={false}>
          {barre && cellW > 0 ? (
            <View
              pointerEvents="none"
              style={[
                styles.barre,
                {
                  backgroundColor: accent,
                  width: Math.min(16, cellW * 0.58),
                  left: NAME_W + GUTTER_W + cellW * barre.fret + (cellW - Math.min(16, cellW * 0.58)) / 2,
                  top: barre.from * ROW_H + 7,
                  height: (barre.to - barre.from + 1) * ROW_H - 14,
                },
              ]}
            />
          ) : null}
          {Array.from({ length: STRING_COUNT }, (_, stringIndex) => {
            const shaped = shape !== null;
            const value = shaped ? shape[stringIndex] : -2;
            const muted = shaped && value < 0;
            const open = value === 0;
            const dottedFret = value > 0 ? value : -1;
            const mark = !shaped ? "" : muted ? "×" : open ? "○" : "";
            return (
              <View key={stringIndex} style={styles.row}>
                <Text style={styles.stringName} maxFontSizeMultiplier={1.2}>{STRING_LABELS[stringIndex]}</Text>
                <Text style={[styles.gutter, mark === "×" ? styles.mutedMark : styles.openMark]} maxFontSizeMultiplier={1.2}>{mark}</Text>
                <View
                  style={styles.track}
                  onLayout={stringIndex === 0 ? (event) => {
                    const next = event.nativeEvent.layout.width;
                    setTrackW((current) => (Math.abs(current - next) < 1 ? current : next));
                  } : undefined}
                >
                  <GuitarString index={stringIndex} pluckRef={pluckRef} reduceMotion={reduceMotion} />
                  {frets.map((fret) => {
                    const midi = midiAt(stringIndex, fret);
                    const highlighted = highlightPc !== null && ((midi % 12) + 12) % 12 === highlightPc;
                    const selected = stringIndex === selectedString && fret === selectedFret;
                    const dotted = fret === dottedFret;
                    const accessible = hideNames
                      ? fret === 0
                      : notesMode
                        ? true
                        : dotted || (open && fret === 0) || (muted && fret === 0);
                    return (
                      <FretCell
                        key={fret}
                        stringIndex={stringIndex}
                        fret={fret}
                        highlighted={highlighted}
                        selected={selected}
                        dotted={dotted}
                        accessible={accessible}
                        label={cellCopy(stringIndex, fret, dotted, open, muted, hideNames)}
                        accent={accent}
                        onTapFret={onTapFret}
                      />
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      </GestureDetector>
      <View style={styles.markerRow}>
        <View style={{ width: NAME_W + GUTTER_W }} />
        {frets.map((fret) => (
          <View key={fret} style={styles.markerCell}>
            {fret === 12 ? (
              <View style={styles.doubleDot}>
                <View style={styles.inlay} />
                <View style={styles.inlay} />
              </View>
            ) : MARKERS.has(fret) ? <View style={styles.inlay} /> : null}
            <Text style={styles.fretNo} maxFontSizeMultiplier={1.15}>{fret}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wood: {
    backgroundColor: "#4a2a18",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#7a4b2a",
    paddingTop: 6,
    paddingBottom: 6,
    overflow: "hidden",
  },
  headstock: {
    backgroundColor: "#2a160e",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: 6,
    borderBottomColor: "#f3ead7",
  },
  headstockTitle: {
    color: "#f6ecdf",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4,
    textAlign: "center",
    marginBottom: 6,
  },
  pegs: { flexDirection: "row", justifyContent: "space-between" },
  peg: { alignItems: "center", gap: 3 },
  pegDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#d6d3cd",
    borderWidth: 1,
    borderColor: "#8a8680",
  },
  pegLabel: { color: "#f6ecdf", fontSize: 10, fontWeight: "800" },
  row: { height: ROW_H, flexDirection: "row", alignItems: "center" },
  stringName: { width: NAME_W, textAlign: "center", color: "#f6ecdf", fontWeight: "700", fontSize: 13 },
  gutter: { width: GUTTER_W, textAlign: "center", fontSize: 12, fontWeight: "700" },
  openMark: { color: "#d8f3c8" },
  mutedMark: { color: "#f0b4b4" },
  track: { flex: 1, height: ROW_H, flexDirection: "row", position: "relative" },
  string: { position: "absolute", left: 0, right: 0, zIndex: 1, borderRadius: 2 },
  cell: {
    flex: 1,
    height: ROW_H,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 2,
    borderRightColor: "#c5cdd6",
    borderLeftColor: "#f7f1e6",
    zIndex: 2,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: "#f7fbff",
    zIndex: 3,
  },
  markerRow: { flexDirection: "row", alignItems: "center", paddingBottom: 2 },
  markerCell: { flex: 1, alignItems: "center", justifyContent: "flex-end", minHeight: 28 },
  inlay: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#f3e6d0", marginBottom: 2 },
  doubleDot: { flexDirection: "row", gap: 3 },
  fretNo: { color: "#f6ecdf", fontSize: 10 },
  barre: { position: "absolute", borderRadius: 999, opacity: 0.9, zIndex: 0, maxWidth: 18 },
});
