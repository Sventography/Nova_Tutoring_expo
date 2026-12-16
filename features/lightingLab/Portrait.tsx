import React, { Suspense, useEffect, useState } from "react";
import { AppState, Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { lighting, type Setup } from "./model";

// Avoid loading either Three or the mesh when browsing other lessons.
const LivePortrait = React.lazy(() => import("./LivePortrait"));
type PreviewFailure = "graphics" | "memory";

function Reference({ setup }: { setup: Setup }) {
  const angle = Math.atan2(setup.key.x, setup.key.depth) * 180 / Math.PI;
  const source = angle < -52 ? require("./stills/00.jpg")
    : angle < -22 ? require("./stills/rembrandt.jpg")
    : angle > 22 ? (setup.fill ? require("./stills/fill.jpg") : require("./stills/16.jpg"))
    : require("./stills/08.jpg");
  return <Image source={source} resizeMode="contain" style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} />;
}

class StudioBoundary extends React.Component<React.PropsWithChildren<{
  onFailure: (reason: PreviewFailure) => void;
}>, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure("graphics"); }
  render() { return this.state.failed ? null : this.props.children; }
}

function Preview({ setup, onFailure }: { setup: Setup; onFailure: (reason: PreviewFailure) => void }) {
  const [phase, setPhase] = useState<"waiting" | "starting" | "ready">("waiting");
  useEffect(() => {
    // During quick tab changes, let the previous screen release its GL view.
    // Expo can also fail to send a surface-created event on low-memory devices.
    if (phase === "ready") return;
    const timer = phase === "waiting"
      ? setTimeout(() => setPhase("starting"), 260)
      : setTimeout(() => onFailure("graphics"), 8000);
    return () => clearTimeout(timer);
  }, [phase, onFailure]);
  return (
    <>
      {phase !== "waiting" && (
        <StudioBoundary onFailure={onFailure}>
          <Suspense fallback={null}>
            <LivePortrait setup={setup} onReady={() => setPhase("ready")} onFailure={onFailure} />
          </Suspense>
        </StudioBoundary>
      )}
      {phase !== "ready" && <Reference setup={setup} />}
    </>
  );
}

export default function Portrait({ setup }: { setup: Setup }) {
  const [fallback, onFailure] = useState<PreviewFailure | null>(null);
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(() => AppState.currentState === "active");
  useEffect(() => {
    const changes = AppState.addEventListener("change", state => setForeground(state === "active"));
    const memory = Platform.OS === "ios" ? AppState.addEventListener("memoryWarning", () => onFailure("memory")) : null;
    setForeground(AppState.currentState === "active");
    return () => {
      changes?.remove();
      memory?.remove();
    };
  }, [onFailure]);
  const { left, right } = lighting(setup);
  const description = Math.abs(left - right) < 0.08 ? "Both cheeks have similar light."
    : `The ${left > right ? "left" : "right"} cheek is brighter.`;
  return (
    <View testID="lighting-portrait" style={{ flex: 1, alignItems: "center" }}>
      <LinearGradient colors={["#083245", "#0b6670", "#083245"]} style={{ aspectRatio: 1, height: "100%" }}
        pointerEvents="none" accessible accessibilityRole="image"
        accessibilityLabel={fallback ? "Studio reference image" : `Studio portrait. ${description}`}>
        {focused && foreground && (fallback
          ? <Reference setup={setup} />
          : <Preview setup={setup} onFailure={onFailure} />)}
      </LinearGradient>
      {fallback && (
        <Pressable accessibilityRole="button" accessibilityLabel="Try live 3D again"
          onPress={() => onFailure(null)}
          style={{ position: "absolute", bottom: 0, width: "100%", backgroundColor: "#142333",
            minHeight: 44, padding: 6, justifyContent: "center" }}>
          <Text style={{ color: "#ffffff", textAlign: "center" }}>
            {fallback === "memory" ? "Live 3D paused to free memory." : "Live 3D unavailable."} Showing a still. Tap to retry.
          </Text>
        </Pressable>
      )}
    </View>
  );
}
