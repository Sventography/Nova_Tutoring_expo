import React, { useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../app/context/ThemeContext";
import { NIGHT_STUDIO_GOLD } from "../../app/_lib/nightStudioTab";
import {
  B2B_ACCESSIBILITY_HINT,
  B2B_COPY,
  b2bFallbackMessage,
  bannerIsConfigured,
  openB2BPricing,
  resolveB2BVariant,
  type B2BPlacement,
  type B2BVariant,
} from "./b2bEntry";

export function nightStudioB2BCardBackground(tokens: { id: string; card: string }) {
  return tokens.id === "theme:default" ? "#0E2034" : tokens.card;
}

export function NightStudioB2BBanner({
  placement = "night-studio-home",
}: {
  placement?: B2BPlacement;
}) {
  const { tokens } = useTheme();
  const [variant, setVariant] = useState<B2BVariant>(Platform.OS === "ios" ? "inquiry" : "default");
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void resolveB2BVariant().then((next) => {
      if (live) setVariant(next);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!bannerIsConfigured()) return null;

  const gold = tokens.isDark ? NIGHT_STUDIO_GOLD.darkActive : NIGHT_STUDIO_GOLD.lightActive;
  const cardBg = nightStudioB2BCardBackground(tokens);
  const copy = B2B_COPY[variant];

  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={copy.accessibilityLabel}
        accessibilityHint={B2B_ACCESSIBILITY_HINT}
        testID="night-studio-b2b-entry"
        onPress={() => {
          void openB2BPricing(placement).then((result) => {
            setFailedUrl(result.ok ? null : result.url);
          });
        }}
        style={({ pressed }) => ({
          borderWidth: 1.5,
          borderRadius: 20,
          padding: 16,
          gap: 6,
          minHeight: 56,
          backgroundColor: placement === "night-studio-home" ? "#141418" : cardBg,
          borderColor: placement === "night-studio-home" ? "#D4AF37" : gold,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Text style={{ color: placement === "night-studio-home" ? "#F5D77F" : gold, fontSize: 12, lineHeight: 18, fontWeight: "800", letterSpacing: 1.3 }}>
          {copy.kicker}
        </Text>
        <Text style={{ color: placement === "night-studio-home" ? "#F8F7F4" : tokens.cardText, fontSize: 16, lineHeight: 24, fontWeight: "700" }}>
          {copy.title}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ flex: 1, color: placement === "night-studio-home" ? "#D4AF37" : gold, fontSize: 16, lineHeight: 24, fontWeight: "700" }}>
            {copy.link}
          </Text>
          <Ionicons name="arrow-forward" size={18} color={placement === "night-studio-home" ? "#D4AF37" : gold} />
        </View>
      </Pressable>
      {failedUrl ? (
        <Text selectable accessibilityLiveRegion="polite" style={{ color: tokens.cardText, fontSize: 14, lineHeight: 20 }}>
          {b2bFallbackMessage(failedUrl)}
        </Text>
      ) : null}
    </View>
  );
}
