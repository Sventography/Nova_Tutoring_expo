import { useEffect } from "react";
import { Text, type TextProps } from "react-native";
import { useTheme } from "../context/ThemeContext";

const ThemeText = Text as typeof Text & { defaultProps?: Partial<TextProps> };

export default function GlobalTextDefaults() {
  const { tokens } = useTheme();

  useEffect(() => {
    const previous = ThemeText.defaultProps;
    ThemeText.defaultProps = { ...previous, style: [previous?.style, { color: tokens.text }] };
    return () => { ThemeText.defaultProps = previous; };
  }, [tokens.text]);

  return null;
}
