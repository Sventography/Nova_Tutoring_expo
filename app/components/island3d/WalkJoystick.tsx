import React, { useEffect, useMemo } from "react";
import { PanResponder, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import {
  STICK_DEADZONE,
  clearWalkStick,
  noteWalkActivity,
  type IslandWalkControl,
} from "../../_lib/islandWalk";

const PAD = 118;
const REACH = 44;

/**
 * On-screen stick. Deflection is stored on the shared control object and the
 * knob is a Reanimated shared value, so a finger move does not re-render React.
 */
export default function WalkJoystick({
  controlRef,
  wake,
  resetRef,
}: {
  controlRef: React.MutableRefObject<IslandWalkControl>;
  wake: () => void;
  resetRef: React.MutableRefObject<() => void>;
}) {
  const knobX = useSharedValue(0);
  const knobY = useSharedValue(0);
  const knobStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: knobX.value },
      { translateY: knobY.value },
    ] as [{ translateX: number }, { translateY: number }],
  }));

  useEffect(() => {
    resetRef.current = () => {
      knobX.value = 0;
      knobY.value = 0;
    };
    return () => {
      resetRef.current = () => {};
    };
  }, [knobX, knobY, resetRef]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => {
          if (!controlRef.current.inputEnabled) return false;
          controlRef.current.claimed = true;
          return true;
        },
        onMoveShouldSetPanResponder: () => {
          if (!controlRef.current.inputEnabled) return false;
          controlRef.current.claimed = true;
          return true;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          if (!controlRef.current.inputEnabled) return;
          controlRef.current.claimed = true;
          const placed = place(controlRef.current, 0, 0);
          knobX.value = placed.dx;
          knobY.value = placed.dy;
          wake();
        },
        onPanResponderMove: (_event, gesture) => {
          if (!controlRef.current.inputEnabled) {
            release(controlRef.current, knobX, knobY);
            return;
          }
          const placed = place(controlRef.current, gesture.dx, gesture.dy);
          knobX.value = placed.dx;
          knobY.value = placed.dy;
          wake();
        },
        onPanResponderRelease: () => release(controlRef.current, knobX, knobY),
        onPanResponderTerminate: () => release(controlRef.current, knobX, knobY),
      }),
    [controlRef, knobX, knobY, wake]
  );

  return (
    <View
      accessibilityLabel="Walking joystick. Slide up to walk, slide sideways to turn."
      accessibilityRole="adjustable"
      style={styles.pad}
      {...pan.panHandlers}
    >
      <Animated.View pointerEvents="none" style={[styles.knob, knobStyle] as never} />
      <Text pointerEvents="none" style={styles.caption}>
        Slide
      </Text>
    </View>
  );
}

function place(control: IslandWalkControl, gestureX: number, gestureY: number) {
  if (!control.inputEnabled) {
    clearWalkStick(control);
    control.moving = false;
    return { dx: 0, dy: 0 };
  }
  let dx = Number.isFinite(gestureX) ? gestureX : 0;
  let dy = Number.isFinite(gestureY) ? gestureY : 0;
  const length = Math.hypot(dx, dy);
  if (length > REACH && length > 0) {
    dx = (dx / length) * REACH;
    dy = (dy / length) * REACH;
  }
  control.claimed = true;
  control.stickX = dx / REACH;
  control.stickY = -dy / REACH;
  control.moving = Math.hypot(control.stickX, control.stickY) >= STICK_DEADZONE;
  noteWalkActivity(control);
  return { dx, dy };
}

function release(
  control: IslandWalkControl,
  knobX: { value: number },
  knobY: { value: number }
) {
  clearWalkStick(control);
  control.moving = false;
  noteWalkActivity(control);
  knobX.value = 0;
  knobY.value = 0;
}

const styles = StyleSheet.create({
  pad: {
    width: PAD,
    height: PAD,
    borderRadius: PAD / 2,
    backgroundColor: "rgba(8,18,36,0.72)",
    borderWidth: 2,
    borderColor: "rgba(186,230,253,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  knob: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#f6d66f",
  },
  caption: {
    position: "absolute",
    bottom: 8,
    color: "#e0f2fe",
    fontSize: 11,
    fontWeight: "800",
  },
});
