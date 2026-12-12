import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { recordCrash } from "../_lib/crashLog";
import AsyncStorage from "@react-native-async-storage/async-storage";

type State = { error: unknown };

export default class AppErrorBoundary extends React.Component<React.PropsWithChildren, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown) {
    void recordCrash(error, "render", AsyncStorage);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const detail = this.state.error instanceof Error && this.state.error.message
      ? this.state.error.message
      : "Something on this screen stopped working.";
    return (
      <View style={styles.wrap}>
        <Text accessibilityRole="header" style={styles.title}>Nova hit a problem</Text>
        <Text style={styles.body}>
          This screen stopped instead of closing the app. Your account is still signed in.
        </Text>
        <Text style={styles.detail}>{detail}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Try this screen again"
          onPress={() => this.setState({ error: null })}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: "#06121a",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  title: { color: "#e6f4ff", fontSize: 22, fontWeight: "800", marginBottom: 8 },
  body: { color: "#b7c9d6", fontSize: 16, lineHeight: 22, textAlign: "center" },
  detail: { color: "#8fb4c4", fontSize: 13, marginTop: 12, textAlign: "center" },
  button: {
    marginTop: 20,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0e7490",
  },
  buttonText: { color: "#f8fdff", fontWeight: "800" },
});
