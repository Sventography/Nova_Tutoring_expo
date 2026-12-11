import React from "react";
import { AppRegistry, View, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import CreativeIslandPrototype from "../../components/creativeIsland/CreativeIslandPrototype";

class Boundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <View style={{ flex: 1, backgroundColor: "#091729", padding: 32 }}><Text style={{ color: "#fff3d2", fontSize: 24 }}>The prototype could not open.</Text><Text style={{ color: "#b5c4ce", marginTop: 16 }}>Reload to reopen your saved preview. Your Nova account and original Island are separate from this preview.</Text></View>;
    return this.props.children;
  }
}

function Preview() {
  return <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><Boundary><CreativeIslandPrototype /></Boundary></SafeAreaProvider>;
}

AppRegistry.registerComponent("CreativeIsland", () => Preview);
AppRegistry.runApplication("CreativeIsland", { rootTag: document.getElementById("root") });
