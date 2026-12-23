import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { ISLAND_WALK_FPS_ENABLED } from "../../_lib/islandWalk";

/**
 * Lightweight frame-interval readout. Mounted only when the dev flag is on,
 * and the label refreshes a few times a second rather than every frame.
 */
export default function IslandWalkFps({
  samplesRef,
}: {
  samplesRef: React.MutableRefObject<number[]>;
}) {
  const [label, setLabel] = useState("FPS …");

  useEffect(() => {
    if (!ISLAND_WALK_FPS_ENABLED) return undefined;
    const timer = setInterval(() => {
      const samples = samplesRef.current.splice(0, samplesRef.current.length);
      if (samples.length === 0) {
        setLabel("FPS idle");
        return;
      }
      const average =
        samples.reduce((sum, sample) => sum + sample, 0) / samples.length;
      const fps = average > 0 ? 1000 / average : 0;
      setLabel(`${fps.toFixed(0)} FPS · ${average.toFixed(1)} ms`);
    }, 500);
    return () => clearInterval(timer);
  }, [samplesRef]);

  if (!ISLAND_WALK_FPS_ENABLED) return null;

  return (
    <View pointerEvents="none" style={styles.pill}>
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: "absolute",
    top: 52,
    left: 12,
    borderRadius: 999,
    backgroundColor: "rgba(2,6,23,0.72)",
    borderWidth: 1,
    borderColor: "rgba(186,230,253,0.35)",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  text: {
    color: "#e0f2fe",
    fontSize: 10,
    fontWeight: "800",
  },
});
