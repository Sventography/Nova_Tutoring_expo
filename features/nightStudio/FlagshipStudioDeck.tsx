import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { StudioText } from "./StudioText";
import { FLAGSHIP_WAVES, type FlagshipStudioCard } from "./flagshipCatalog";
import { nightStudioHaptic } from "./v2/haptics";

const GOLD = {
  bg: "#09090B",
  card: "#141418",
  border: "#1F1F26",
  gold: "#D4AF37",
  goldBright: "#F5D77F",
  ivory: "#F8F7F4",
  muted: "#B8B3A6",
} as const;

const DECK_COPY: Record<string, string> = {
  "learn-to-sing": "Match pitch and keep the tone steady.",
  "guitar-ukulele": "Plant clean shapes and stay in time.",
  piano: "Read the staff, hear the interval, land the beat.",
  painting: "Place the focus, then separate light from shadow.",
  cinematography: "Lock exposure, shape the key, cover the scene.",
  screenwriting: "Open on a want, then write the turn.",
  "coding-lab": "Run a tiny program and read the console.",
  astronomy: "Find a landmark star, then trace the pattern.",
  "anatomy-biology": "Name the part, then follow the system.",
};

export function FlagshipStudioDeck({
  onOpen,
}: {
  onOpen: (studio: FlagshipStudioCard) => void;
}) {
  return (
    <View style={styles.wrap} testID="night-studio-flagship-deck">
      <StudioText style={styles.kicker}>FLAGSHIP STUDIOS</StudioText>
      <StudioText style={styles.lead}>
        Nine interactive benches. Open one and work with your hands.
      </StudioText>
      {FLAGSHIP_WAVES.map((wave) => (
        <View key={wave.id} style={styles.wave}>
          <StudioText accessibilityRole="header" style={styles.waveTitle}>{wave.title}</StudioText>
          <View style={styles.waveRule} />
          {wave.studios.map((studio) => (
            <Pressable
              key={studio.id}
              accessibilityRole="button"
              accessibilityLabel={`${studio.title}. ${DECK_COPY[studio.id] ?? studio.summary}`}
              testID={`night-studio-card-${studio.id}`}
              onPress={() => {
                void nightStudioHaptic("selection");
                onOpen(studio);
              }}
              style={({ pressed }) => [styles.card, pressed ? styles.cardOn : null]}
            >
              <View style={styles.row}>
                <StudioText style={styles.cardKicker}>{studio.kicker}</StudioText>
                <Ionicons name="chevron-forward" size={20} color={GOLD.gold} />
              </View>
              <StudioText style={styles.cardTitle}>{studio.title}</StudioText>
              <StudioText numberOfLines={2} style={styles.cardSummary}>{DECK_COPY[studio.id] ?? studio.summary}</StudioText>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  kicker: { color: GOLD.gold, fontSize: 12, lineHeight: 18, fontWeight: "800", letterSpacing: 1.6 },
  lead: { color: GOLD.muted, fontSize: 15, lineHeight: 22 },
  wave: { gap: 10 },
  waveTitle: { color: GOLD.goldBright, fontSize: 20, lineHeight: 26, fontWeight: "800" },
  waveRule: { height: 1, backgroundColor: GOLD.gold, opacity: 0.35 },
  card: {
    borderWidth: 1,
    borderColor: GOLD.border,
    backgroundColor: GOLD.card,
    borderRadius: 20,
    padding: 18,
    gap: 8,
    minHeight: 44,
  },
  cardOn: { borderColor: GOLD.gold },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardKicker: { color: GOLD.goldBright, fontSize: 12, lineHeight: 18, fontWeight: "800", letterSpacing: 1.1, flex: 1 },
  cardTitle: { color: GOLD.ivory, fontSize: 20, lineHeight: 26, fontWeight: "800" },
  cardSummary: { color: GOLD.muted, fontSize: 15, lineHeight: 22 },
});
