import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { dealSteps, gradeOrder, moveStep } from "../_lib/orderQuestion";

const CYAN = "#00E5FF";
const NEON = "#39FF14";
const WRONG = "#ff6b6b";
const SLOT = 70;
const CARD_HEIGHT = 62;
const SNAP = { damping: 13, stiffness: 190, mass: 0.7 };

type Mark = "correct" | "wrong";

type OrderQuestionProps = {
  steps: string[];
  onDragActive: (active: boolean) => void;
  onSolved: () => void;
};

export default function OrderQuestion({
  steps,
  onDragActive,
  onSolved,
}: OrderQuestionProps) {
  const [order, setOrder] = useState(() => dealSteps(steps));
  const [marks, setMarks] = useState<Record<string, Mark> | null>(null);
  const [solved, setSolved] = useState(false);
  const orderRef = useRef(order);
  const solvedRef = useRef(false);
  const onSolvedRef = useRef(onSolved);
  const onDragActiveRef = useRef(onDragActive);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  orderRef.current = order;
  onSolvedRef.current = onSolved;
  onDragActiveRef.current = onDragActive;

  useEffect(() => {
    const report = (active: boolean) => onDragActiveRef.current(active);
    return bindOrderDragLock(report);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      onDragActiveRef.current(false);
    };
  }, []);

  const place = (label: string, toIndex: number) => {
    if (solvedRef.current) return orderRef.current;
    const next = moveStep(orderRef.current, label, toIndex);
    if (next === orderRef.current) return next;
    orderRef.current = next;
    setOrder([...next]);
    return next;
  };

  return (
    <View>
      <Text style={styles.hint}>Drag the steps into order.</Text>
      <View style={[styles.board, { height: steps.length * SLOT }]}>
        {steps.map((step, index) => (
          <Text
            key={`slot-${step}`}
            style={[styles.slotIndex, { top: index * SLOT + 18 }]}
          >
            {index + 1}
          </Text>
        ))}
        {order.map((label) => (
          <StepCard
            key={label}
            label={label}
            index={order.indexOf(label)}
            count={steps.length}
            mark={marks?.[label] ?? null}
            frozen={solved}
            onMove={(toIndex) => {
              place(label, toIndex);
            }}
            onRelease={(toIndex) => {
              const next = place(label, toIndex);
              const placed = Object.fromEntries(
                next.map((step, index) => [step, index])
              );
              const grades = gradeOrder(steps, placed);
              setMarks(
                Object.fromEntries(
                  steps.map((step, index) => [step, grades[index]])
                )
              );
              if (
                !solvedRef.current &&
                grades.every((grade) => grade === "correct")
              ) {
                solvedRef.current = true;
                setSolved(true);
                timerRef.current = setTimeout(() => onSolvedRef.current(), 720);
              }
            }}
            onDragStart={() => {
              if (!solvedRef.current) setMarks(null);
            }}
          />
        ))}
        {solved ? <CompletionSweep height={steps.length * SLOT} /> : null}
      </View>
      {solved ? (
        <Text style={styles.done}>{steps.join(" → ")}</Text>
      ) : null}
    </View>
  );
}

function StepCard({
  label,
  index,
  count,
  mark,
  frozen,
  onMove,
  onRelease,
  onDragStart,
}: {
  label: string;
  index: number;
  count: number;
  mark: Mark | null;
  frozen: boolean;
  onMove: (toIndex: number) => void;
  onRelease: (toIndex: number) => void;
  onDragStart: () => void;
}) {
  const top = useSharedValue(index * SLOT);
  const scale = useSharedValue(1);
  const dragging = useSharedValue(false);
  const origin = useSharedValue(index * SLOT);
  const didDrag = useRef(false);
  const indexRef = useRef(index);
  const onMoveRef = useRef(onMove);
  const onReleaseRef = useRef(onRelease);
  const onDragStartRef = useRef(onDragStart);
  indexRef.current = index;
  onMoveRef.current = onMove;
  onReleaseRef.current = onRelease;
  onDragStartRef.current = onDragStart;

  useEffect(() => {
    if (dragging.value) return;
    top.value = withSpring(index * SLOT, SNAP);
  }, [dragging, index, top]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .enabled(!frozen)
        .activeOffsetY([-6, 6])
        .onTouchesDown(() => {
          if (frozen) return;
          dragLock(true);
        })
        .onTouchesUp(() => {
          if (!didDrag.current) dragLock(false);
        })
        .onStart(() => {
          if (frozen) return;
          didDrag.current = true;
          dragging.value = true;
          origin.value = indexRef.current * SLOT;
          top.value = origin.value;
          scale.value = withSpring(1.04, SNAP);
          onDragStartRef.current();
        })
        .onUpdate((event) => {
          if (!didDrag.current) return;
          const nextTop = origin.value + event.translationY;
          top.value = clamp(nextTop, -8, (count - 1) * SLOT + 8);
          const nextIndex = clamp(Math.round(nextTop / SLOT), 0, count - 1);
          if (nextIndex !== indexRef.current) onMoveRef.current(nextIndex);
        })
        .onFinalize((event) => {
          const moved = didDrag.current;
          didDrag.current = false;
          dragging.value = false;
          scale.value = withSpring(1, SNAP);
          dragLock(false);
          if (!moved) return;
          const nextTop = origin.value + (event?.translationY ?? 0);
          const nextIndex = clamp(Math.round(nextTop / SLOT), 0, count - 1);
          top.value = withSpring(nextIndex * SLOT, SNAP);
          onReleaseRef.current(nextIndex);
        }),
    [count, dragging, frozen, origin, scale, top]
  );

  const animatedStyle = useAnimatedStyle(() => ({
    top: top.value,
    zIndex: dragging.value ? 2 : 0,
    elevation: dragging.value ? 8 : 0,
    transform: [{ scale: scale.value }],
  }));

  const tone =
    mark === "correct" ? styles.correct : mark === "wrong" ? styles.wrong : null;

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        accessibilityLabel={`${label}. Drag up or down to reorder.`}
        accessibilityHint={
          mark === "correct"
            ? "Correct position"
            : mark === "wrong"
              ? "Not in the correct position"
              : "Release to check this position"
        }
        style={[styles.card, tone, webCard, animatedStyle]}
      >
        <Text style={styles.grip}>≡</Text>
        <Text style={[styles.label, mark === "correct" && styles.correctText]}>
          {label}
        </Text>
      </Animated.View>
    </GestureDetector>
  );
}

let dragLock: (active: boolean) => void = () => {};

function bindOrderDragLock(lock: (active: boolean) => void) {
  dragLock = lock;
  return () => {
    if (dragLock === lock) dragLock = () => {};
  };
}

function CompletionSweep({ height }: { height: number }) {
  const travel = useSharedValue(0);

  useEffect(() => {
    travel.value = withTiming(1, {
      duration: 680,
      easing: Easing.out(Easing.cubic),
    });
  }, [travel]);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.45 + (1 - Math.abs(travel.value - 0.5) * 2) * 0.55,
    transform: [{ translateY: travel.value * Math.max(0, height - 18) }],
  }));

  return (
    <View
      pointerEvents="none"
      style={styles.sweep}
      accessibilityLabel="Process complete"
    >
      <Animated.View style={[styles.glow, glowStyle]} />
    </View>
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

const webCard: ViewStyle | null =
  Platform.OS === "web"
    ? ({ touchAction: "none", userSelect: "none" } as ViewStyle)
    : null;

const styles = StyleSheet.create({
  hint: {
    color: CYAN,
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 8,
  },
  board: {
    position: "relative",
    marginBottom: 8,
  },
  slotIndex: {
    position: "absolute",
    left: 0,
    width: 22,
    textAlign: "center",
    color: CYAN,
    opacity: 0.7,
    fontWeight: "800",
    fontSize: 13,
  },
  card: {
    position: "absolute",
    left: 28,
    right: 0,
    height: CARD_HEIGHT,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: CYAN,
    backgroundColor: "rgba(0, 229, 255, 0.06)",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
  },
  grip: {
    color: CYAN,
    fontSize: 18,
    fontWeight: "900",
    marginRight: 10,
    opacity: 0.8,
  },
  label: {
    color: CYAN,
    fontSize: 16,
    fontWeight: "800",
    flex: 1,
  },
  correct: {
    backgroundColor: "rgba(57, 255, 20, 0.22)",
    borderColor: NEON,
  },
  wrong: {
    backgroundColor: "rgba(255, 107, 107, 0.18)",
    borderColor: WRONG,
  },
  correctText: {
    color: NEON,
    fontWeight: "900",
  },
  done: {
    color: NEON,
    fontWeight: "800",
    fontSize: 14,
    marginBottom: 8,
  },
  sweep: {
    ...StyleSheet.absoluteFillObject,
    left: 28,
  },
  glow: {
    height: 16,
    borderRadius: 8,
    backgroundColor: NEON,
  },
});
