import React, { useMemo, useRef, useState } from "react";
import { PanResponder, StyleSheet, Text, View } from "react-native";
import { clearWalkInput, walkStick, walkStickClaimed } from "../../_lib/islandWalk";

const PAD = 112;
const CENTER = PAD / 2;
const REACH = 42;

/**
 * Large on-screen stick. It claims the touch so the island's orbit drag
 * does not pan the camera while a child is trying to walk.
 */
export default function WalkJoystick() {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const setKnobRef = useRef(setKnob);
  setKnobRef.current = setKnob;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          walkStickClaimed.current = true;
          place(event.nativeEvent.locationX, event.nativeEvent.locationY, setKnobRef);
        },
        onPanResponderMove: (event) => {
          place(event.nativeEvent.locationX, event.nativeEvent.locationY, setKnobRef);
        },
        onPanResponderRelease: () => {
          clearWalkInput();
          setKnobRef.current({ x: 0, y: 0 });
        },
        onPanResponderTerminate: () => {
          clearWalkInput();
          setKnobRef.current({ x: 0, y: 0 });
        },
      }),
    []
  );

  return (
    <View
      accessibilityLabel="Walking joystick. Slide to move around the island."
      accessibilityRole="adjustable"
      onTouchStart={() => {
        walkStickClaimed.current = true;
      }}
      style={styles.pad}
      {...pan.panHandlers}
    >
      <View
        pointerEvents="none"
        style={[
          styles.knob,
          { transform: [{ translateX: knob.x }, { translateY: knob.y }] },
        ]}
      />
      <Text pointerEvents="none" style={styles.caption}>
        Slide
      </Text>
    </View>
  );
}

function place(
  locationX: number,
  locationY: number,
  setKnobRef: React.MutableRefObject<(next: { x: number; y: number }) => void>
) {
  let dx = locationX - CENTER;
  let dy = locationY - CENTER;
  const len = Math.hypot(dx, dy);
  if (len > REACH && len > 0) {
    dx = (dx / len) * REACH;
    dy = (dy / len) * REACH;
  }
  walkStick.current = {
    x: dx / REACH,
    y: -dy / REACH,
  };
  setKnobRef.current({ x: dx, y: dy });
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
