import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { constellationsFor, viewableConstellation } from "../../features/nightStudio/starMap";

export default function NightStarMap({ done, accent, text }: { done: readonly string[]; accent: string; text: string }) {
  const rows = constellationsFor(done);
  const [open, setOpen] = useState(false);
  const [interest, setInterest] = useState<string | null>(null);
  if (!rows.length) return null;
  const viewing = interest ? viewableConstellation(rows, interest) : null;
  const ink = { color: text };
  return (
    <View style={{ gap: 8 }}>
      <Pressable accessibilityRole="button" onPress={() => { setOpen(value => !value); setInterest(null); }}>
        <Text style={{ color: accent, fontWeight: "700" }}>{open ? "Hide star map" : "Star map"}</Text>
      </Pressable>
      {open ? rows.map(row => (
        <View key={row.interest} style={{ gap: 4 }}>
          {row.complete ? (
            <Pressable accessibilityRole="button" onPress={() => setInterest(row.interest)}>
              <Text style={ink}>{row.label} constellation · {row.lit} stars</Text>
            </Pressable>
          ) : (
            <Text style={ink}>{row.label} · {row.lit} of 3 stars</Text>
          )}
        </View>
      )) : null}
      {viewing ? (
        <View accessibilityLabel={`${viewing.label} constellation`} style={{ gap: 4 }}>
          <Text style={{ color: accent, fontWeight: "700" }}>{viewing.label}</Text>
          {viewing.stars.map(star => <Text key={star.id} style={ink}>★ {star.title}</Text>)}
        </View>
      ) : null}
    </View>
  );
}
