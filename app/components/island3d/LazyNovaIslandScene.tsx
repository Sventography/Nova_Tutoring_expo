import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

type SceneComponent = typeof import("./NovaIsland3DScene").default;

/**
 * The Island screen can paint its progress and controls before three.js parses.
 * The 3D module stays out of the first Island evaluation and is released with
 * the screen that renders it.
 */
export default function LazyNovaIslandScene({
  retryKey = 0,
  ...props
}: React.ComponentProps<SceneComponent> & { retryKey?: number }) {
  const [Scene, setScene] = useState<SceneComponent | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(false);
    setScene(null);
    import("./NovaIsland3DScene")
      .then((mod) => {
        if (live) setScene(() => mod.default);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [retryKey]);

  if (failed) {
    throw new Error("Nova Island couldn't load its 3D view.");
  }

  if (!Scene) {
    return (
      <View style={[styles.pending, { height: props.height ?? 450 }]}>
        <ActivityIndicator color="#67e8f9" />
      </View>
    );
  }

  return <Scene {...props} />;
}

const styles = StyleSheet.create({
  pending: {
    alignItems: "center",
    justifyContent: "center",
  },
});
