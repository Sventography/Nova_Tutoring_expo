import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Link } from "expo-router";

export default function NightStudioCheckoutSuccess() {
  return (
    <View style={styles.page}>
      <Text style={styles.kicker}>NIGHT STUDIO</Text>
      <Text style={styles.title} accessibilityRole="header">
        You are subscribed
      </Text>
      <Text style={styles.copy}>
        Your Night Studio plan is being confirmed. You can return to pricing or open the studio in Nova.
      </Text>
      <Link href="/night-studio/pricing" asChild>
        <Pressable accessibilityRole="link" style={styles.cta}>
          <Text style={styles.ctaText}>Back to pricing</Text>
        </Pressable>
      </Link>
      <Link href="/night-studio" asChild>
        <Pressable accessibilityRole="link" style={styles.secondary}>
          <Text style={styles.secondaryText}>Open Night Studio</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: "#070709",
    paddingHorizontal: 24,
    paddingVertical: 48,
    gap: 14,
    justifyContent: "center",
  },
  kicker: { color: "#D4AF37", fontSize: 13, letterSpacing: 2.4, fontWeight: "800" },
  title: { color: "#F7F1DE", fontSize: 34, lineHeight: 40, fontWeight: "800" },
  copy: { color: "#C8C2B0", fontSize: 17, lineHeight: 26, maxWidth: 560 },
  cta: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: "#D4AF37",
    alignItems: "center",
    justifyContent: "center",
    maxWidth: 280,
  },
  ctaText: { color: "#070709", fontSize: 16, fontWeight: "800" },
  secondary: { minHeight: 44, justifyContent: "center" },
  secondaryText: { color: "#F3D37A", fontSize: 16, fontWeight: "700" },
});
