import React from "react";
import { Text as NativeText, type TextProps } from "react-native";
import { NIGHT_STUDIO_THEME } from "./theme";

export function StudioText({ style, ...props }: TextProps) {
  return <NativeText {...props} style={[{ color: NIGHT_STUDIO_THEME.text, fontSize: 16, lineHeight: 24 }, style]} />;
}
