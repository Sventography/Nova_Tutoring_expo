import React, { useState } from "react";
import { Image, type ImageSourcePropType, Pressable, StyleSheet, Text, View } from "react-native";

// Original ad frames and new camera-distance and value renders from the same
// Blender scene. Static steps should not reserve a second GL surface.
const examples = {
  "film-light": [
    ["Key light on the left", require("./stills/00.jpg"), "The light comes from our left. Look at the shadow to the right of her nose."],
    ["Key light on the right", require("./stills/16.jpg"), "Now the nose shadow falls to our left. Look for the tiny reflection in her eye."],
  ],
  "film-lens": [
    ["Close · 22 mm", require("./stills/lens22.jpg"), "Compare the width of her nose with the width of her face."],
    ["Farther · 85 mm", require("./stills/lens85.jpg"), "The camera moves back. A longer lens keeps the eyes about the same distance apart in the frame."],
  ],
  "art-value": [
    ["Color", require("./stills/fill.jpg"), "Find the brightest part of her cheek and the darkest part of her hair."],
    ["Grayscale", require("./stills/value.jpg"), "Look for the same bright and dark areas without the color."],
  ],
  "film-cut": [
    ["First shot", require("./stills/08.jpg"), "What might she be looking at? Imagine the next shot shows a bowl of soup."],
    ["Same expression", require("./stills/08.jpg"), "Now picture an empty room after this shot. Does her expression feel different?"],
  ],
} as const;

export type PortraitTopic = keyof typeof examples;

export function PortraitExample({ topic, step = 0, interactive = false }: {
  topic: PortraitTopic; step?: number; interactive?: boolean;
}) {
  const [choice, setChoice] = useState(0);
  const index = interactive ? choice : Math.min(1, step);
  const pair: readonly (readonly [string, ImageSourcePropType, string])[] = examples[topic];
  const [label, image, caption] = pair[index];
  return (
    <View style={styles.card}>
      <Image source={image} style={styles.frame} resizeMode="contain" accessibilityLabel={label} />
      {interactive ? (
        <View style={styles.row}>
          {pair.map(([name], i) => (
            <Pressable key={name} accessibilityRole="button" accessibilityState={{ selected: i === choice }}
              style={[styles.button, choice === i && styles.active]} onPress={() => setChoice(i)}>
              <Text style={[styles.label, choice === i && styles.dark]}>{name}</Text>
            </Pressable>
          ))}
        </View>
      ) : <Text style={styles.label}>{label}</Text>}
      <Text style={styles.caption} accessibilityLiveRegion="polite">{caption}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#0d2336", borderRadius: 16, overflow: "hidden", gap: 10, paddingBottom: 14 },
  frame: { height: 245, width: "100%" },
  row: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 6 },
  button: { minHeight: 44, justifyContent: "center", borderRadius: 12, paddingHorizontal: 10, backgroundColor: "#243b54" },
  active: { backgroundColor: "#8de2d6" },
  dark: { color: "#0b2336" },
  label: { color: "#f7fbff", fontWeight: "700", textAlign: "center" },
  caption: { fontSize: 16, lineHeight: 22, textAlign: "center", color: "#e1eafa", paddingHorizontal: 14 },
});
