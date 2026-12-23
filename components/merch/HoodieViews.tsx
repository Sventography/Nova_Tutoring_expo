import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo, Animated, Easing, Image, PanResponder, Platform,
  Pressable, StyleSheet, Text, View, type ViewStyle,
} from "react-native";

type HoodieProps = {
  sku: string;
  photos: Readonly<{ front: number; back: number }>;
  color?: string;
  product?: string;
  compact?: boolean;
};

const sides = ["Front", "Back"] as const;
// RN's native style type omits the web-only grab cursor and touch-action.
const webDrag = Platform.OS === "web" && ({
  touchAction: "pan-y pinch-zoom", cursor: "grab", userSelect: "none",
} as unknown as ViewStyle);

// The parent keys this viewer by SKU, so a new color always opens on its own front.
export function HoodieViews({ sku, photos, color, compact, product = "Nova hoodie" }: HoodieProps) {
  const [side, setSide] = useState(0);
  const [width, setWidth] = useState(0);
  const [reduced, setReduced] = useState(true);
  const position = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let live = true;
    const motion = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (live) setReduced(value);
    }).catch(() => {});
    return () => {
      live = false;
      motion?.remove();
      position.stopAnimation();
    };
  }, [position]);

  const show = useCallback((next: number) => {
    setSide(next);
    if (reduced) {
      position.setValue(next);
      return;
    }
    Animated.timing(position, {
      toValue: next,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [position, reduced]);

  const drag = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) =>
      width > 0 && Math.abs(dx) > 6 && Math.abs(dx) > 1.35 * Math.abs(dy),
    onPanResponderGrant: () => position.stopAnimation(),
    onPanResponderMove: (_, { dx }) => {
      if (!reduced) position.setValue(Math.max(0, Math.min(1, side - dx / width)));
    },
    onPanResponderRelease: (_, { dx, vx }) => {
      const swipe = Math.abs(dx) >= Math.min(width * 0.2, 72) ||
        (Math.abs(dx) > 14 && Math.abs(vx) > 0.55);
      show(swipe ? (dx < 0 ? 1 : 0) : side);
    },
    onPanResponderTerminationRequest: () => true,
    onPanResponderTerminate: () => show(side),
  }), [position, reduced, show, side, width]);

  const translateX = useMemo(() => position.interpolate({
    inputRange: [0, 1], outputRange: [0, -width],
  }), [position, width]);

  return (
    <View style={styles.stage} testID={(sku.startsWith("tee_") ? "tee-" : "hoodie-") + sku}>
      <View
        style={[styles.window, { height: compact ? 226 : 300 }, webDrag]}
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
        {...drag.panHandlers}
        accessible accessibilityRole="image"
        accessibilityLabel={[color, product, sides[side]].filter(Boolean).join(" · ")}
        accessibilityHint="Swipe sideways or use the Front and Back buttons to change the view"
      >
        <Animated.View pointerEvents="none" style={[styles.strip, { transform: [{ translateX }] }]}>
          <Image source={photos.front} resizeMode="contain" fadeDuration={0} accessible={false} style={styles.photo} />
          <Image source={photos.back} resizeMode="contain" fadeDuration={0} accessible={false} style={styles.photo} />
        </Animated.View>
      </View>
      <View style={styles.controls}>
        {sides.map((label, index) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: side === index }}
            onPress={() => show(index)}
            style={({ pressed }) => [
              styles.button, side === index && styles.selected, pressed && { opacity: 0.75 },
            ]}
          >
            <Text style={[styles.label, side === index && styles.selectedText]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { overflow: "hidden", borderRadius: 15, backgroundColor: "#f1f5f9" },
  window: { overflow: "hidden", width: "100%" },
  strip: { flexDirection: "row", width: "200%", height: "100%" },
  photo: { width: "50%", height: "100%" },
  controls: { flexDirection: "row", gap: 6, padding: 5, backgroundColor: "#e2ebf2" },
  button: { flex: 1, minHeight: 44, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  selected: { backgroundColor: "#10213b" },
  label: { color: "#344f6b", fontWeight: "800", fontSize: 14, textAlign: "center" },
  selectedText: { color: "#55ece2" },
});
