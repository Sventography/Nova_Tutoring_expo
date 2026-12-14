import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { companionKeyboardShift } from "../_lib/companionKeyboard";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

const MIN_SCALE = 0.64;
const MAX_SCALE = 1.7;
const PLACE_KEY = "@nova/companion.place.v1";

type SavedPlace = {
  nx: number;
  ny: number;
  scale: number;
};

type CompanionDockProps = {
  screenKey: string;
  ownerKey: string;
  baseWidth: number;
  baseHeight: number;
  /** Space already taken above the safe area, such as the app header. */
  topInset: number;
  /** Extra space to keep clear above the tab bar. Ask uses this for the composer. */
  bottomExtra: number;
  onTap: () => void;
  onLongPress?: () => void;
  children: React.ReactNode;
};

function storageKey(owner: string, screen: string) {
  return `${PLACE_KEY}/${owner}/${screen || "/"}`;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    if (Platform.OS === "web" && typeof matchMedia === "function") {
      const query = matchMedia("(prefers-reduced-motion: reduce)");
      const apply = () => setReduced(query.matches);
      apply();
      query.addEventListener?.("change", apply);
      return () => {
        live = false;
        query.removeEventListener?.("change", apply);
      };
    }
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (live) setReduced(!!value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (value) => setReduced(!!value)
    );
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

/**
 * Moves and resizes one companion. A tap is left for the reaction.
 * A one-finger drag moves it, and a two-finger pinch resizes it.
 * The position and size are remembered for this person on this screen.
 */
export default function CompanionDock({
  screenKey,
  ownerKey,
  baseWidth,
  baseHeight,
  topInset,
  bottomExtra,
  onTap,
  onLongPress,
  children,
}: CompanionDockProps) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = usePrefersReducedMotion();
  const [custom, setCustom] = useState(false);
  const [ready, setReady] = useState(false);

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const scale = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startScale = useSharedValue(1);
  const minX = useSharedValue(8);
  const minY = useSharedValue(topInset);
  const maxX = useSharedValue(screenW - 8);
  const maxY = useSharedValue(screenH - 80);
  const baseW = useSharedValue(baseWidth);
  const baseH = useSharedValue(baseHeight);
  const reducedSV = useSharedValue(reduced ? 1 : 0);
  const revealed = useSharedValue(0);
  const keyboardLift = useSharedValue(0);
  const keyboardShrink = useSharedValue(1);
  const keyboardFade = useSharedValue(1);

  const tabClearance = (Platform.OS === "web" ? 72 : 68) + Math.max(0, insets.bottom);
  const bounds = {
    minX: Math.max(8, insets.left),
    minY: Math.max(topInset, insets.top),
    maxX: screenW - Math.max(8, insets.right),
    maxY: screenH - tabClearance - bottomExtra,
  };

  const remember = useCallback(
    (nx: number, ny: number, nextScale: number) => {
      const place: SavedPlace = {
        nx: Math.min(1, Math.max(0, nx)),
        ny: Math.min(1, Math.max(0, ny)),
        scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale)),
      };
      const customized =
        Math.abs(place.nx - 1) > 0.04 ||
        Math.abs(place.ny - 1) > 0.04 ||
        Math.abs(place.scale - 1) > 0.04;
      setCustom(customized);
      void AsyncStorage.setItem(
        storageKey(ownerKey, screenKey),
        JSON.stringify(place)
      ).catch(() => {});
    },
    [ownerKey, screenKey]
  );

  const placeToPoint = useCallback(
    (place: SavedPlace) => {
      const sc = Math.min(MAX_SCALE, Math.max(MIN_SCALE, place.scale || 1));
      const w = baseWidth * sc;
      const h = baseHeight * sc;
      const spanX = Math.max(0, bounds.maxX - bounds.minX - w);
      const spanY = Math.max(0, bounds.maxY - bounds.minY - h);
      return {
        x: bounds.minX + Math.min(1, Math.max(0, place.nx)) * spanX,
        y: bounds.minY + Math.min(1, Math.max(0, place.ny)) * spanY,
        scale: sc,
      };
    },
    [baseHeight, baseWidth, bounds.maxX, bounds.maxY, bounds.minX, bounds.minY]
  );

  useEffect(() => {
    revealed.value = ready ? 1 : 0;
  }, [ready, revealed]);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, (event) => {
      const shift = companionKeyboardShift({
        y: y.value,
        height: baseHeight * scale.value,
        screenHeight: screenH,
        keyboardHeight: event.endCoordinates?.height ?? 0,
        composerClearance: 72,
      });
      const motion = (value: number) =>
        reduced ? withTiming(value, { duration: 0 }) : withTiming(value, { duration: 220 });
      keyboardLift.value = motion(-shift.lift);
      keyboardShrink.value = motion(shift.scale);
      keyboardFade.value = motion(shift.opacity);
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      const motion = (value: number) =>
        reduced ? withTiming(value, { duration: 0 }) : withTiming(value, { duration: 180 });
      keyboardLift.value = motion(0);
      keyboardShrink.value = motion(1);
      keyboardFade.value = motion(1);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [baseHeight, keyboardFade, keyboardLift, keyboardShrink, reduced, scale, screenH, y]);

  useEffect(() => {
    minX.value = bounds.minX;
    minY.value = bounds.minY;
    maxX.value = bounds.maxX;
    maxY.value = bounds.maxY;
    baseW.value = baseWidth;
    baseH.value = baseHeight;
    reducedSV.value = reduced ? 1 : 0;
  }, [
    baseH,
    baseHeight,
    baseW,
    baseWidth,
    bounds.maxX,
    bounds.maxY,
    bounds.minX,
    bounds.minY,
    maxX,
    maxY,
    minX,
    minY,
    reduced,
    reducedSV,
  ]);

  useEffect(() => {
    let live = true;
    setReady(false);
    const fallback: SavedPlace = { nx: 1, ny: 1, scale: 1 };
    AsyncStorage.getItem(storageKey(ownerKey, screenKey))
      .then((raw) => {
        if (!live) return;
        let place = fallback;
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as SavedPlace;
            if (Number.isFinite(parsed?.nx) && Number.isFinite(parsed?.ny)) {
              place = {
                nx: parsed.nx,
                ny: parsed.ny,
                scale: Number.isFinite(parsed.scale) ? parsed.scale : 1,
              };
            }
          } catch {
            place = fallback;
          }
        }
        const point = placeToPoint(place);
        x.value = point.x;
        y.value = point.y;
        scale.value = point.scale;
        setCustom(
          Math.abs(place.nx - 1) > 0.04 ||
            Math.abs(place.ny - 1) > 0.04 ||
            Math.abs(place.scale - 1) > 0.04
        );
        setReady(true);
      })
      .catch(() => {
        if (!live) return;
        const point = placeToPoint(fallback);
        x.value = point.x;
        y.value = point.y;
        scale.value = 1;
        setCustom(false);
        setReady(true);
      });
    return () => {
      live = false;
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(scale);
    };
  }, [ownerKey, placeToPoint, scale, screenKey, x, y]);

  const reset = useCallback(() => {
    const point = placeToPoint({ nx: 1, ny: 1, scale: 1 });
    const anim = (value: number) =>
      reduced ? withTiming(value, { duration: 0 }) : withSpring(value, { damping: 18, stiffness: 220 });
    x.value = anim(point.x);
    y.value = anim(point.y);
    scale.value = anim(1);
    setCustom(false);
    void AsyncStorage.removeItem(storageKey(ownerKey, screenKey)).catch(() => {});
  }, [ownerKey, placeToPoint, reduced, scale, screenKey, x, y]);

  const tapRef = useRef(onTap);
  const longRef = useRef(onLongPress);
  tapRef.current = onTap;
  longRef.current = onLongPress;
  const fireTap = useCallback(() => {
    tapRef.current();
  }, []);
  const fireLong = useCallback(() => {
    longRef.current?.();
  }, []);

  const gesture = useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Pinch()
          .onBegin(() => {
            startScale.value = scale.value;
          })
          .onUpdate((event) => {
            const next = Math.min(
              MAX_SCALE,
              Math.max(MIN_SCALE, startScale.value * event.scale)
            );
            const width = baseW.value * next;
            const height = baseH.value * next;
            scale.value = next;
            x.value = Math.min(
              Math.max(x.value, minX.value),
              Math.max(minX.value, maxX.value - width)
            );
            y.value = Math.min(
              Math.max(y.value, minY.value),
              Math.max(minY.value, maxY.value - height)
            );
          })
          .onEnd(() => {
            const width = baseW.value * scale.value;
            const height = baseH.value * scale.value;
            const spanX = Math.max(1, maxX.value - minX.value - width);
            const spanY = Math.max(1, maxY.value - minY.value - height);
            runOnJS(remember)(
              (x.value - minX.value) / spanX,
              (y.value - minY.value) / spanY,
              scale.value
            );
          }),
        Gesture.Race(
          Gesture.Pan()
            .maxPointers(1)
            .minDistance(14)
            .onBegin(() => {
              startX.value = x.value;
              startY.value = y.value;
            })
            .onUpdate((event) => {
              const width = baseW.value * scale.value;
              const height = baseH.value * scale.value;
              x.value = Math.min(
                Math.max(startX.value + event.translationX, minX.value),
                Math.max(minX.value, maxX.value - width)
              );
              y.value = Math.min(
                Math.max(startY.value + event.translationY, minY.value),
                Math.max(minY.value, maxY.value - height)
              );
            })
            .onEnd(() => {
              const width = baseW.value * scale.value;
              const height = baseH.value * scale.value;
              const centerX = x.value + width / 2;
              const centerY = y.value + height / 2;
              const toLeft = Math.abs(centerX - minX.value);
              const toRight = Math.abs(maxX.value - centerX);
              const toTop = Math.abs(centerY - minY.value);
              const toBottom = Math.abs(maxY.value - centerY);
              const nearest = Math.min(toLeft, toRight, toTop, toBottom);
              let nextX = x.value;
              let nextY = y.value;
              if (nearest === toLeft) nextX = minX.value;
              else if (nearest === toRight) {
                nextX = Math.max(minX.value, maxX.value - width);
              } else if (nearest === toTop) nextY = minY.value;
              else nextY = Math.max(minY.value, maxY.value - height);
              const spring = (value: number) =>
                reducedSV.value
                  ? withTiming(value, { duration: 0 })
                  : withSpring(value, {
                      damping: 18,
                      stiffness: 220,
                      mass: 0.55,
                    });
              x.value = spring(nextX);
              y.value = spring(nextY);
              const spanX = Math.max(1, maxX.value - minX.value - width);
              const spanY = Math.max(1, maxY.value - minY.value - height);
              runOnJS(remember)(
                (nextX - minX.value) / spanX,
                (nextY - minY.value) / spanY,
                scale.value
              );
            }),
          Gesture.LongPress()
            .minDuration(560)
            .maxDistance(12)
            .onStart(() => {
              runOnJS(fireLong)();
            }),
          Gesture.Tap()
            .maxDuration(260)
            .maxDistance(12)
            .onEnd(() => {
              runOnJS(fireTap)();
            })
        )
      ),
    [
      baseH,
      baseW,
      fireLong,
      fireTap,
      maxX,
      maxY,
      minX,
      minY,
      reducedSV,
      remember,
      scale,
      startScale,
      startX,
      startY,
      x,
      y,
    ]
  );

  const moveStyle = useAnimatedStyle((): any => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value + keyboardLift.value },
    ],
    opacity: revealed.value * keyboardFade.value,
  }));

  const scaleStyle = useAnimatedStyle((): any => ({
    transform: [{ scale: scale.value * keyboardShrink.value }],
  }));

  const resetStyle = useAnimatedStyle((): any => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.mover,
          { width: baseWidth, height: baseHeight },
          moveStyle,
        ]}
      >
        <GestureDetector gesture={gesture}>
          <Animated.View style={[styles.scalable, scaleStyle]}>
            {children}
          </Animated.View>
        </GestureDetector>
        {custom ? (
          <Animated.View pointerEvents="box-none" style={[styles.reset, resetStyle]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reset companion size and position"
              onPress={reset}
              hitSlop={8}
              style={styles.resetButton}
            >
              <Text style={styles.resetText}>Reset</Text>
            </Pressable>
          </Animated.View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  mover: {
    position: "absolute",
    left: 0,
    top: 0,
  },
  scalable: {
    width: "100%",
    height: "100%",
    transformOrigin: "left top",
  },
  reset: {
    position: "absolute",
    top: 2,
    left: 2,
    transformOrigin: "left top",
  },
  resetButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(226,232,240,0.45)",
    backgroundColor: "rgba(2,8,20,0.92)",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  resetText: {
    color: "#e2e8f0",
    fontSize: 11,
    fontWeight: "800",
  },
});
