import React from "react";
import { View } from "react-native";
import { StudioText } from "../StudioText";
import { NIGHT_STUDIO_THEME as T } from "../theme";

// All instruction is available offline, with no autoplay or remote media.
export function Guide({ tips }: { tips: readonly string[] }) {
  return (
    <View style={{ gap: 14 }}>
      {tips.map((tip, index) => (
        <View
          key={tip}
          style={{ flexDirection: "row", gap: 12, padding: 16, backgroundColor: T.card, borderRadius: 16 }}
        >
          <StudioText style={{ color: T.gold, fontWeight: "bold" }}>0{index + 1}</StudioText>
          <StudioText style={{ flex: 1 }}>{tip}</StudioText>
        </View>
      ))}
    </View>
  );
}
