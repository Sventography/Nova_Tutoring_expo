import React, { Suspense } from "react";
import { Image, Text, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { lighting, type Setup } from "./model";

// Avoid loading either Three or the mesh when browsing other lessons.
const LivePortrait = React.lazy(() => import("./LivePortrait"));

function Reference({ setup, unavailable }: { setup: Setup; unavailable?: boolean }) {
  const angle = Math.atan2(setup.key.x, setup.key.depth) * 180 / Math.PI;
  const source = angle < -52 ? require("./stills/00.jpg")
    : angle < -22 ? require("./stills/rembrandt.jpg")
    : angle > 22 ? (setup.fill ? require("./stills/fill.jpg") : require("./stills/16.jpg"))
    : require("./stills/08.jpg");
  return (
    <View style={{ flex: 1 }}>
      <Image source={source} resizeMode="contain" style={{ width: "100%", flex: 1 }} />
      {unavailable && (
        <Text style={{ color: "#ffffff", backgroundColor: "#142333", textAlign: "center", padding: 6 }}>
          Live 3D unavailable. Showing the closest studio example.
        </Text>
      )}
    </View>
  );
}

class StudioBoundary extends React.Component<React.PropsWithChildren<{ setup: Setup }>, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <Reference setup={this.props.setup} unavailable /> : this.props.children;
  }
}

export default function Portrait({ setup }: { setup: Setup }) {
  const focused = useIsFocused();
  const { left, right } = lighting(setup);
  const description = Math.abs(left - right) < 0.08 ? "Both cheeks have similar light."
    : `The ${left > right ? "left" : "right"} cheek is brighter.`;
  return (
    <View testID="lighting-portrait" accessible accessibilityRole="image" accessibilityLabel={`Studio portrait. ${description}`}
      pointerEvents="none" style={{ flex: 1, alignItems: "center" }}>
      <LinearGradient colors={["#083245", "#0b6670", "#083245"]} style={{ aspectRatio: 1, height: "100%" }}>
        {focused && (
          <StudioBoundary setup={setup}>
            <Suspense fallback={<Reference setup={setup} />}>
              <LivePortrait setup={setup} />
            </Suspense>
          </StudioBoundary>
        )}
      </LinearGradient>
    </View>
  );
}
