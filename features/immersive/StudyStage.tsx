import React, { useLayoutEffect, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BACK_TAP_TARGET, topSafePadding } from "../../app/_lib/screenChrome";
import { useTheme } from "../../app/context/ThemeContext";
import { useImmersiveMode } from "./useImmersiveMode";

type Props = {
  title: string;
  exitLabel: string;
  onExit: () => void;
  children: React.ReactNode;
  // A direct tab, such as Brainteasers, can return to its docked view in place.
  onExpand?: () => void;
  inactive?: boolean;
  scrollKey?: string | number;
  step?: number;
  total?: number;
  subtitle?: string;
  appearance?: "studio";
};

/** Keep the way out pinned while the activity can scroll above the keyboard. */
export function StudyStage({ title, exitLabel, onExit, onExpand, inactive = false, step, total, scrollKey = step, subtitle, appearance, children }: Props) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const fullscreen = !onExpand;
  const scroll = useRef<ScrollView>(null);
  const studio = appearance === "studio";
  // Scroll without re-mounting exercises, so local input and media state survive.
  useLayoutEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [scrollKey]);
  useImmersiveMode(fullscreen && !inactive, onExit);
  const progress = step !== undefined && total && total > 0
    ? Math.min(1, Math.max(0, step / total)) : null;
  const accent = studio ? "#D4AF37" : tokens.id === "theme:default" ? "#4FE1D1" : tokens.accent;
  const text = studio ? "#F7F1DE" : tokens.text;
  const card = studio ? "#161820" : tokens.card;
  const border = studio ? "rgba(212,175,55,0.28)" : tokens.border;
  const muted = studio ? "#C8C2B0" : tokens.cardText;
  return (
    <LinearGradient
      colors={studio ? ["#070709", "#0E0F14", "#070709"] : tokens.id === "theme:default" ? ["#0D1936", "#082435", "#06131F"] : tokens.gradient}
      style={[s.root, inactive && { display: "none" }, {
        paddingTop: fullscreen ? topSafePadding(insets.top) : 8,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }]}
    >
      <View style={s.controls}>
        <Text accessibilityRole="header" style={[s.title, { color: text }]}>{title}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={onExpand ? "Enter full screen" : exitLabel}
          onPress={onExpand ?? onExit}
          style={[s.close, { backgroundColor: card, borderColor: border }]}
        >
          <Ionicons name={onExpand ? "expand-outline" : "close"} size={23} color={text} />
        </Pressable>
      </View>
      <ScrollView
        ref={scroll}
        style={s.scroll}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[s.body, { paddingBottom: fullscreen ? insets.bottom + 24 : 24 }]}
      >
        {subtitle ? <Text style={[s.subtitle, { color: muted }]}>{subtitle}</Text> : null}
        {progress !== null ? (
          <View
            accessibilityRole="progressbar"
            accessibilityLabel={title}
            accessibilityValue={{ min: 0, now: step, max: total }}
            style={[s.track, { backgroundColor: border }]}
          >
            <View style={[s.fill, { backgroundColor: accent, width: `${progress * 100}%` }]} />
          </View>
        ) : null}
        {children}
      </ScrollView>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  controls: { maxWidth: 680, width: "100%", alignSelf: "center", paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, fontSize: 22, fontWeight: "900" },
  close: { width: BACK_TAP_TARGET, height: BACK_TAP_TARGET, borderRadius: BACK_TAP_TARGET / 2, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  scroll: { flex: 1 },
  body: { flexGrow: 1, width: "100%", maxWidth: 680, alignSelf: "center", paddingHorizontal: 18, paddingTop: 10 },
  subtitle: { fontSize: 16, fontWeight: "700", marginBottom: 10 },
  track: { borderRadius: 8, height: 5, overflow: "hidden", marginBottom: 18 },
  fill: { height: "100%", borderRadius: 8 },
});
