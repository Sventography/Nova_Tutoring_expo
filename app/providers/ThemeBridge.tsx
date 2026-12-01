import React, { type PropsWithChildren, useMemo } from "react";
import { useTheme } from "../context/ThemeContext";

export function useThemeColors() {
  const { tokens } = useTheme();
  return useMemo(() => ({
    ...tokens,
    primary: tokens.accent,
    muted: tokens.cardText,
    subtext: tokens.cardText,
  }), [tokens]);
}

export default function ThemeBridge({ children }: PropsWithChildren) {
  return <>{children}</>;
}
