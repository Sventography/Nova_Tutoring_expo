/** Night Studio Wave 3 Black & Gold tokens. All text pairs meet WCAG AA (>= 4.5:1). */

export const NIGHT_STUDIO_TOKENS = {
  obsidian: "#09090B",
  elevated: "#141418",
  border: "#1F1F26",
  gold: "#D4AF37",
  goldHighlight: "#F5D77F",
  ivory: "#F8F7F4",
  secondary: "#B8B3A6",
  danger: "#F0A8A0",
  success: "#9BE7C4",
  onGold: "#09090B",
} as const;

export type NightStudioTokenName = keyof typeof NIGHT_STUDIO_TOKENS;

export const NIGHT_STUDIO_CONTRAST_PAIRS: ReadonlyArray<{
  name: string;
  foreground: string;
  background: string;
}> = [
  { name: "ivory on obsidian", foreground: NIGHT_STUDIO_TOKENS.ivory, background: NIGHT_STUDIO_TOKENS.obsidian },
  { name: "ivory on elevated", foreground: NIGHT_STUDIO_TOKENS.ivory, background: NIGHT_STUDIO_TOKENS.elevated },
  { name: "ivory on border", foreground: NIGHT_STUDIO_TOKENS.ivory, background: NIGHT_STUDIO_TOKENS.border },
  { name: "secondary on obsidian", foreground: NIGHT_STUDIO_TOKENS.secondary, background: NIGHT_STUDIO_TOKENS.obsidian },
  { name: "secondary on elevated", foreground: NIGHT_STUDIO_TOKENS.secondary, background: NIGHT_STUDIO_TOKENS.elevated },
  { name: "gold on obsidian", foreground: NIGHT_STUDIO_TOKENS.gold, background: NIGHT_STUDIO_TOKENS.obsidian },
  { name: "gold on elevated", foreground: NIGHT_STUDIO_TOKENS.gold, background: NIGHT_STUDIO_TOKENS.elevated },
  { name: "gold highlight on obsidian", foreground: NIGHT_STUDIO_TOKENS.goldHighlight, background: NIGHT_STUDIO_TOKENS.obsidian },
  { name: "gold highlight on elevated", foreground: NIGHT_STUDIO_TOKENS.goldHighlight, background: NIGHT_STUDIO_TOKENS.elevated },
  { name: "danger on obsidian", foreground: NIGHT_STUDIO_TOKENS.danger, background: NIGHT_STUDIO_TOKENS.obsidian },
  { name: "success on obsidian", foreground: NIGHT_STUDIO_TOKENS.success, background: NIGHT_STUDIO_TOKENS.obsidian },
  { name: "obsidian on gold", foreground: NIGHT_STUDIO_TOKENS.onGold, background: NIGHT_STUDIO_TOKENS.gold },
  { name: "obsidian on gold highlight", foreground: NIGHT_STUDIO_TOKENS.onGold, background: NIGHT_STUDIO_TOKENS.goldHighlight },
];

function parseHex(color: string): [number, number, number] | null {
  const hex = color.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}

function channel(value: number) {
  const scaled = value / 255;
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: string) {
  const rgb = parseHex(color);
  if (!rgb) return null;
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

export function contrastRatio(foreground: string, background: string) {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  if (first == null || second == null) return 0;
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

export const CONTRAST_AA = 4.5;

export function assertNightStudioContrast() {
  return NIGHT_STUDIO_CONTRAST_PAIRS.map((pair) => ({
    ...pair,
    ratio: contrastRatio(pair.foreground, pair.background),
    passes: contrastRatio(pair.foreground, pair.background) >= CONTRAST_AA,
  }));
}
