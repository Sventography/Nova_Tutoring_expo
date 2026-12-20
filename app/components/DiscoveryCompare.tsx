import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Polygon, Rect } from "react-native-svg";
import { exampleFor } from "../_lib/discoveryExamples";
import { mountainPalette } from "../_lib/discoveryLabs";
import { useTheme } from "../context/ThemeContext";

export function DiscoveryCompare({ id, interactive = false }: { id: string; interactive?: boolean }) {
  const { tokens } = useTheme();
  const [index, setIndex] = useState(0);
  const pair = exampleFor(id);
  if (!pair) return null;
  const [name, image, caption] = pair[index];
  return (
    <View style={styles.panel}>
      {interactive && <Text style={[styles.instruction, { color: tokens.text }]}>Switch between the examples. What changes?</Text>}
      <View style={styles.figure} accessible accessibilityLiveRegion="polite" accessibilityLabel={name + ". " + caption}>
        <Text style={styles.topic}>{name}</Text>
        <Text style={styles.image}>{image}</Text>
        <Text style={styles.caption}>{caption}</Text>
      </View>
      {interactive && (
        <View style={styles.row}>
          {pair.map(([label], n) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityState={{ selected: n === index }}
              style={[styles.option, { backgroundColor: tokens.card, borderColor: index === n ? tokens.accent : tokens.border }]}
              onPress={() => setIndex(n)}
            >
              <Text style={{ color: tokens.text, fontWeight: "700", textAlign: "center" }}>{n === index ? "✓ " : ""}{label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export function MountainLayers({ level }: { level: number }) {
  const palette = mountainPalette(level);
  return (
    <Svg width="100%" height={160} viewBox="0 0 320 160" accessibilityRole="image"
      accessibilityLabel={level === 0 ? "Three mountain ridges with strong colors." : "The same ridges. Haze softens the farthest peaks most."}>
      <Rect x={0} y={0} width={320} height={160} rx={8} fill="#d5e3ec"/>
      <Polygon points="0,105 60,36 87,63 148,18 218,81 261,41 320,93 320,160 0,160" fill={palette.far}/>
      <Polygon points="0,120 58,79 104,112 176,57 250,106 290,70 320,105 320,160 0,160" fill={palette.middle}/>
      <Polygon points="0,142 47,111 100,137 163,101 231,141 280,103 320,134 320,160 0,160" fill={palette.near}/>
    </Svg>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 10 },
  instruction: { fontSize: 16, lineHeight: 23 },
  figure: { gap: 14, minHeight: 172, justifyContent: "center", backgroundColor: "#0B1C32", padding: 18, borderRadius: 18 },
  topic: { color: "#81E8DB", textAlign: "center", fontSize: 16, fontWeight: "700" },
  image: { color: "#FFF3CF", textAlign: "center", fontSize: 29, fontWeight: "700" },
  caption: { color: "#F2F6FF", textAlign: "center", fontSize: 17, lineHeight: 24 },
  row: { flexDirection: "row", gap: 10 },
  option: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48, padding: 10, borderRadius: 12, borderWidth: 2 },
});
