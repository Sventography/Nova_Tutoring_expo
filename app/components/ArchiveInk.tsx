import React from "react";
import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { useFonts } from "expo-font";

const handwriting = { NoraHand: require("../../assets/fonts/ReenieBeanie.ttf") };

export function ArchiveInk({ author, children, style }: {
  author: "nora" | "nova" | "record";
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  const [loaded] = useFonts(handwriting);
  return (
    <Text selectable style={[ink[author], author === "nora" && loaded && ink.handwriting, style]}>
      {children}
    </Text>
  );
}

const ink = StyleSheet.create({
  nora: { color: "#9f2539", fontSize: 27, lineHeight: 34 },
  handwriting: { fontFamily: "NoraHand" },
  nova: { color: "#374585", fontSize: 18, lineHeight: 27, fontStyle: "italic" },
  record: { color: "#393532", fontSize: 17, lineHeight: 25 },
});
