import React, { useMemo } from "react";
import { PanResponder, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import {
  clearWalkStick,
  noteWalkActivity,
  type IslandWalkControl,
} from "../../_lib/islandWalk";

const PAD = 118;
const CENTER = PAD / 2;
const REACH = 44;

/**
 * On-screen stick. Deflection is stored on the shared control object and the
 * knob is a Reanimated shared value, so a finger move does not re-render React.
 */
export default function WalkJoystick({
  controlRef,
  wake,
}: {
  controlRef: React.MutableRefObject<IslandWalkControl>;
  wake: () => void;
}) {
  const knobX = useSharedValue(0);
  const knobY = useSharedValue(0);
  const knobStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: knobX.value },
      { translateY: knobY.value },
    ] as [{ translateX: number }, { translateY: number }],
  }));

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => {
          controlRef.current.claimed = true;
          return true;
        },
        onMoveShouldSetPanResponder: () => {
          controlRef.current.claimed = true;
          return true;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          controlRef.current.claimed = true;
          const placed = place(controlRef.current, event.nativeEvent.locationX, event.nativeEvent.locationY);
          knobX.value = placed.dx;
          knobY.value = placed.dy;
          wake();
        },
        onPanResponderMove: (event) => {
          const placed = place(controlRef.current, event.nativeEvent.locationX, event.nativeEvent.locationY);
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

function place(control: IslandWalkControl, locationX: number, locationY: number) {
  let dx = locationX - CENTER;
  let dy = locationY - CENTER;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
    dx = 0;
    dy = 0;
  }
  const length = Math.hypot(dx, dy);
  if (length > REACH && length > 0) {
    dx = (dx / length) * REACH;
    dy = (dy / length) * REACH;
  }
  control.claimed = true;
  control.stickX = dx / REACH;
  control.stickY = -dy / REACH;
  control.moving = true;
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
