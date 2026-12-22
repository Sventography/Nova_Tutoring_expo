import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { StudioText } from "./StudioText";
import { FLAGSHIP_WAVES, type FlagshipStudioCard } from "./flagshipCatalog";

const GOLD = {
  bg: "#09090B",
  card: "#141418",
  border: "#1F1F26",
  gold: "#D4AF37",
  goldBright: "#F5D77F",
  ivory: "#F8F7F4",
  muted: "#B8B3A6",
} as const;

export function FlagshipStudioDeck({
  onOpen,
}: {
  onOpen: (studio: FlagshipStudioCard) => void;
}) {
  return (
    <View style={styles.wrap} testID="night-studio-flagship-deck">
      <StudioText style={styles.kicker}>FLAGSHIP STUDIOS</StudioText>
      <StudioText style={styles.lead}>
        Nine interactive benches across music, visual arts, and coding & science. Open one to work with your hands.
      </StudioText>
      {FLAGSHIP_WAVES.map((wave) => (
        <View key={wave.id} style={styles.wave}>
          <StudioText accessibilityRole="header" style={styles.waveTitle}>{wave.title}</StudioText>
          {wave.studios.map((studio) => (
            <Pressable
              key={studio.id}
              accessibilityRole="button"
              accessibilityLabel={`${studio.title}. ${studio.summary}`}
              testID={`night-studio-card-${studio.id}`}
              onPress={() => onOpen(studio)}
              style={({ pressed }) => [styles.card, pressed ? styles.cardOn : null]}
            >
              <View style={styles.row}>
                <StudioText style={styles.cardKicker}>{studio.kicker}</StudioText>
                <Ionicons name="chevron-forward" size={20} color={GOLD.gold} />
              </View>
              <StudioText style={styles.cardTitle}>{studio.title}</StudioText>
              <StudioText style={styles.cardSummary}>{studio.summary}</StudioText>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  kicker: { color: GOLD.gold, fontSize: 12, lineHeight: 18, fontWeight: "800", letterSpacing: 1.3 },
  lead: { color: GOLD.muted, fontSize: 15, lineHeight: 22 },
  wave: { gap: 10 },
  waveTitle: { color: GOLD.ivory, fontSize: 22, lineHeight: 28, fontWeight: "800" },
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
