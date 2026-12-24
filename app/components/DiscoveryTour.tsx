import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext";
import { useIsFocused } from "@react-navigation/native";
import { usePauseDailyWelcome } from "../../features/engagement/DailyWelcomeGate";
import ShadowLab from "./ShadowLab";

const steps = [
  ["Start this lesson", "I’m Nova! Try a sample lesson with me. In a real lesson, you can skip the writing and finish at your own pace."],
  ["Save to my discoveries", "Move the bunny and watch the shadow. Next, try bookmarking the lesson. This demo won’t change your saved list."],
  ["My learning journey", "To find a bookmark, scroll to My learning journey in Discover. You can also filter the catalog with Show saved only."],
  ["Finish tour", "A bookmark reopens the lesson on this device. Save to Journal gives you a separate copy of the lesson template to write in."],
] as const;

export default function DiscoveryTour({ storageKey }: { storageKey: string }) {
  const { tokens } = useTheme();
  const [index, setIndex] = useState<number | null>(null);
  const focused = useIsFocused();
  // The initial storage lookup is part of onboarding too: a slow read must
  // not let a daily promotion appear before we know whether to show the tour.
  usePauseDailyWelcome(focused && (index === null || index >= 0));
  useEffect(() => {
    let active = true;
    setIndex(null);
    AsyncStorage.getItem(storageKey).then(value => {
      if (active) setIndex(current => current === null ? (value === null ? 0 : -1) : current);
    }).catch(() => { if (active) setIndex(current => current === null ? -1 : current); });
    return () => { active = false; };
  }, [storageKey]);

  function done() {
    setIndex(-1);
    void AsyncStorage.setItem(storageKey, "seen").catch(() => {});
  }

  if (index === null || index < 0) {
    return (
      <Pressable accessibilityRole="button" onPress={() => setIndex(0)} style={s.textButton}>
        <Text style={[s.label, { color: tokens.text }]}>Replay Discover tour</Text>
      </Pressable>
    );
  }
  const [label, message] = steps[index];
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Text style={s.title}>Discover tour · {index + 1} of {steps.length}</Text>
        <Pressable accessibilityRole="button" style={s.textButton} onPress={done}>
          <Text style={[s.label, { color: "#E5F0FF" }]}>Skip tour</Text>
        </Pressable>
      </View>
      <View style={s.row}>
        <Image source={require("../assets/guide/nova_guide.png")} resizeMode="contain" accessible={false} style={s.nova} />
        <View style={s.bubble}>
          <View style={s.tail} />
          <Text accessibilityLiveRegion="polite" style={s.speech}>{message}</Text>
        </View>
      </View>
      {index < 2 && <ShadowLab interactive={index === 1} textColor="#E5F0FF" accent="#71EDDB" />}
      {index >= 2 && (
        <View style={s.sample}>
          <Ionicons name={index === 2 ? "bookmark" : "book-outline"} size={22} color="#FFCE81" />
          <Text style={s.title}>{index === 2 ? "Sample bookmark" : "Sample Journal entry"}{"\n"}Why does a shadow change size?</Text>
        </View>
      )}
      <View style={s.row}>
        <Ionicons name="arrow-forward" color="#FFCE81" size={28} />
        <Pressable accessibilityRole="button" style={s.action}
          onPress={() => index === steps.length - 1 ? done() : setIndex(index + 1)}>
          <Text style={[s.label, { color: "#061629" }]}>{label}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 18, backgroundColor: "#0B1C32", padding: 14, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  sample: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, backgroundColor: "#1D3652", borderRadius: 12 },
  title: { flex: 1, color: "#F4F8FF", fontSize: 16, fontWeight: "700", lineHeight: 23 },
  textButton: { minHeight: 44, justifyContent: "center", alignSelf: "flex-end", paddingHorizontal: 6 },
  label: { fontSize: 15, fontWeight: "700", textAlign: "center" },
  nova: { width: "24%", height: 106 },
  bubble: { flex: 1, borderRadius: 15, padding: 12, backgroundColor: "#EAF6FC" },
  tail: { width: 16, height: 16, position: "absolute", backgroundColor: "#EAF6FC", left: -6, top: "45%", transform: [{ rotate: "45deg" }] },
  speech: { color: "#0B1C32", fontSize: 15, lineHeight: 22 },
  action: { backgroundColor: "#71EDDB", flex: 1, minHeight: 48, justifyContent: "center", borderRadius: 14, padding: 12 },
});
