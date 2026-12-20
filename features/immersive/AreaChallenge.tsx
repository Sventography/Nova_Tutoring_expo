import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { squareScale } from "../../app/_lib/discoveryLabs";

const original = squareScale(1);
const doubled = squareScale(2);
const colors = [
  ["#76FFE1", "#26EDCE", "#0AB7A6"],
  ["#FFE198", "#FFAF59", "#F77C4D"],
  ["#CAA0FF", "#A275FA", "#7049D5"],
  ["#9BE0FF", "#6AA6FD", "#4665DA"],
] as const;

function Dimension({ side, length, vertical }: { side: number; length: number; vertical?: boolean }) {
  const shift = -length / 2 - 19;
  return (
    <View style={[s.measure, { width: length }, vertical
      ? { transform: [{ translateX: shift }, { rotate: "-90deg" }] }
      : { transform: [{ translateY: shift }] }]}>
      <View style={s.tick} />
      <View style={s.line} />
      <Text maxFontSizeMultiplier={1.3} style={s.measureText}>{side}</Text>
      <View style={s.line} />
      <View style={s.tick} />
    </View>
  );
}

function TileSquare({ expanded, correct }: { expanded: boolean; correct: boolean }) {
  const { height } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [reduce, setReduce] = useState(true);
  const progress = useRef(new Animated.Value(0)).current;
  const side = expanded ? doubled.length : original.length;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduce(enabled);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => {
      mounted = false;
      subscription?.remove();
    };
  }, []);

  useEffect(() => {
    const toValue = expanded ? 1 : 0;
    if (reduce) {
      progress.setValue(toValue);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue, duration: 410, easing: Easing.inOut(Easing.cubic), useNativeDriver: Platform.OS !== "web",
    });
    animation.start();
    return () => animation.stop();
  }, [expanded, progress, reduce]);

  // Keep each unit tile the same size. The original square slides to the top left
  // as three more copies spread out, so the learner can count the four equal groups.
  const offset = (direction: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [0, direction * width / 4] });
  const visibleSide = expanded ? width : width / 2;

  return (
    <View style={[s.plot, { maxWidth: Math.max(160, Math.min(height * .31, 288)) }]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Dimension side={side} length={visibleSide} />
      <Dimension side={side} length={visibleSide} vertical />
      {colors.map((gradient, i) => (
        <Animated.View key={i} style={[s.group, {
          opacity: i === 0 ? 1 : progress,
          transform: [{ translateX: offset(i % 2 ? 1 : -1) }, { translateY: offset(i < 2 ? -1 : 1) }],
        }]}>
          {[0, 1, 2, 3].map((tile) => (
            <View key={tile} style={s.cell}>
              <LinearGradient colors={gradient} style={s.tile} />
            </View>
          ))}
        </Animated.View>
      ))}
      {correct && (
        <>
          <Text allowFontScaling={false} style={[s.star, { top: -13, right: -6 }]}>✦</Text>
          <Text allowFontScaling={false} style={[s.star, { bottom: -10, left: -6 }]}>✦</Text>
        </>
      )}
    </View>
  );
}

export function AreaChallenge() {
  const [expanded, setExpanded] = useState(false);
  const [guess, setGuess] = useState<number | null>(null);
  const square = expanded ? doubled : original;
  const correct = guess === doubled.areaFactor;
  const feedback = guess == null ? "Pick the area multiplier"
    : correct ? "Correct!"
    : guess === 2 ? "That doubles only one side. Count the groups of four."
    : "That would be 32 squares. How many groups of four fit?";
  const action = expanded ? "Reset the square" : "Double both sides";

  useEffect(() => {
    if (Platform.OS === "ios" && guess != null) AccessibilityInfo.announceForAccessibility(feedback);
  }, [feedback, guess]);

  return (
    <LinearGradient colors={["#091B35", "#143760", "#161B3A", "#0B1529"]} style={s.panel}>
      <Text accessibilityRole="header" style={[s.title, correct && s.mint]}>
        {correct ? "Four times the area!" : "Double each side."}
      </Text>
      <Text style={[s.question, !correct && s.mint]}>
        {correct ? "Twice as wide × twice as tall" : "What happens to the area?"}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${square.length} by ${square.length}, ${square.area} square units. ${action}.`}
        onPress={() => { setExpanded(!expanded); setGuess(null); }}
        style={({ pressed }) => [s.board, pressed && s.pressed]}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {Array.from({ length: 11 }, (_, i) => (
            <React.Fragment key={i}>
              <View style={[s.rule, { top: `${(i + 1) * 100 / 12}%`, width: "100%", height: 1 }]} />
              <View style={[s.rule, { left: `${(i + 1) * 100 / 12}%`, height: "100%", width: 1 }]} />
            </React.Fragment>
          ))}
        </View>
        <TileSquare expanded={expanded} correct={correct} />
        <Text style={s.formula}>{square.length} × {square.length} = {square.area} square units</Text>
        <Text style={[s.action, s.mint]}>{action}</Text>
      </Pressable>
      <View style={s.controls}>
        <Text accessibilityLiveRegion="polite" style={[s.feedback, correct && s.mint]}>
          {guess == null || correct ? feedback.toUpperCase() : feedback}
        </Text>
        <View style={s.answers}>
          {[2, 4, 8].map((value) => {
            const selected = value === guess;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={`${value} times`}
                accessibilityState={{ selected, disabled: correct }}
                disabled={correct}
                onPress={() => { setExpanded(true); setGuess(value); }}
                style={({ pressed }) => [s.choice, selected && (correct ? s.right : s.wrong), pressed && s.pressed]}
              >
                <Text style={[s.value, selected && correct && s.dark]}>{selected && correct ? "✓ " : ""}{value}×</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  panel: { borderRadius: 22, paddingVertical: 18, overflow: "hidden" },
  title: { fontSize: 26, fontWeight: "900", letterSpacing: -.6, textAlign: "center", color: "white", paddingHorizontal: 8 },
  question: { fontSize: 18, fontWeight: "700", textAlign: "center", color: "white", paddingHorizontal: 8, marginTop: 4 },
  mint: { color: "#75FFE2" },
  board: { marginTop: 6, paddingTop: 33, paddingHorizontal: 34, paddingBottom: 12, alignItems: "center" },
  rule: { position: "absolute", backgroundColor: "rgba(156,212,255,0.055)" },
  plot: { width: "100%", aspectRatio: 1, alignItems: "center", justifyContent: "center" },
  group: { position: "absolute", left: "25%", top: "25%", width: "50%", height: "50%", flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "50%", height: "50%", padding: 1.5 },
  tile: { flex: 1, borderRadius: 7, borderWidth: 1, borderColor: "#FFFFFF66", borderTopWidth: 2, borderBottomColor: "#07193466", borderBottomWidth: 3 },
  measure: { position: "absolute", flexDirection: "row", alignItems: "center" },
  tick: { height: 7, width: 1, backgroundColor: "#AED6FA" },
  line: { height: 1, flex: 1, backgroundColor: "#AED6FA" },
  star: { position: "absolute", color: "#FFF6C9", fontSize: 23 },
  measureText: { color: "#FFFFFF", backgroundColor: "#0C1E38", minWidth: 26, textAlign: "center", borderRadius: 5, overflow: "hidden", fontWeight: "800" },
  formula: { marginTop: 16, fontSize: 17, fontWeight: "700", textAlign: "center", color: "white" },
  action: { fontSize: 14, fontWeight: "700", textAlign: "center", marginTop: 6 },
  controls: { marginHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: "#FFFFFF25", gap: 10 },
  feedback: { fontSize: 13, fontWeight: "700", textAlign: "center", color: "#DFE7FF", letterSpacing: .55 },
  answers: { flexDirection: "row", gap: 10 },
  choice: { flex: 1, minHeight: 52, backgroundColor: "#16243C", alignItems: "center", justifyContent: "center", borderRadius: 16, borderWidth: 1, borderColor: "#4A6285" },
  value: { color: "white", fontSize: 22, fontWeight: "800" },
  right: { backgroundColor: "#6FFFE3", borderColor: "#99FFEF" },
  wrong: { backgroundColor: "#642D44", borderColor: "#FFABBD" },
  dark: { color: "#052631" },
  pressed: { opacity: .8 },
});
