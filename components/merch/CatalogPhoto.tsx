import React, { useState } from "react";
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { resolveCatalogArt } from "../../app/_lib/catalogArt";
import { catalogImage, photoHeight } from "./productGallery";

export function CatalogPhoto({ sku, compact = false, onOpen }: {
  sku: string;
  compact?: boolean;
  onOpen?: () => void;
}) {
  const { height } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [ratio, setRatio] = useState(0);
  const [failed, setFailed] = useState(false);
  const image = catalogImage(sku);
  const source = image && resolveCatalogArt(image.key);
  if (!source || failed) {
    return <Text accessibilityLiveRegion="polite" style={s.note}>Photo unavailable. Use the 360° view to see this design.</Text>;
  }
  const shot = (
    <View style={s.frame}>
      <Image source={source} accessible={!onOpen} accessibilityLabel={image.label}
        resizeMode="contain" fadeDuration={0}
        onLayout={e => setWidth(e.nativeEvent.layout.width)}
        onLoad={e => {
          const { width: w, height: h } = e.nativeEvent.source;
          if (w > 0 && h > 0) setRatio(w / h);
        }}
        onError={() => setFailed(true)}
        style={{ width: "100%", height: photoHeight(width, ratio, compact, height) }}
      />
    </View>
  );
  return onOpen ? (
    <Pressable accessibilityRole="button" accessibilityLabel={"Open details for " + image.label} onPress={onOpen}>
      {shot}
    </Pressable>
  ) : shot;
}

const s = StyleSheet.create({
  frame: { width: "100%", padding: 10, backgroundColor: "#f1f5f9", alignItems: "center" },
  note: { padding: 22, color: "#10213b", textAlign: "center", fontSize: 15, lineHeight: 22 },
});
