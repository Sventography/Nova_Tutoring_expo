/** Night Studio Wave 2 Black & Gold tokens. Independent of shop themes. */

export const VISUAL_ARTS_THEME = {
  bg: "#09090B",
  surface: "#141418",
  border: "#1F1F26",
  gold: "#D4AF37",
  goldBright: "#F5D77F",
  text: "#F8F7F4",
  muted: "#B8B3A6",
  ink: "#09090B",
} as const;

export type VisualArtsTheme = typeof VISUAL_ARTS_THEME;

export const CONTRAST_AA = 4.5;

export function parseHex(color: string): [number, number, number] | null {
  const raw = color.trim();
  const hex = raw.startsWith("#") ? raw.slice(1) : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

function channel(value: number) {
  const scaled = value / 255;
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: string) {
  const rgb = parseHex(color);
  if (!rgb) return 0;
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

export function contrastRatio(foreground: string, background: string) {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

export function meetsWcagAa(foreground: string, background: string) {
  return contrastRatio(foreground, background) >= CONTRAST_AA;
}

/** Text/background pairs that Wave 2 studios actually paint. */
export const WAVE2_CONTRAST_PAIRS: Array<{ name: string; fg: string; bg: string }> = [
  { name: "ivory on obsidian", fg: VISUAL_ARTS_THEME.text, bg: VISUAL_ARTS_THEME.bg },
  { name: "ivory on surface", fg: VISUAL_ARTS_THEME.text, bg: VISUAL_ARTS_THEME.surface },
  { name: "ivory on border fill", fg: VISUAL_ARTS_THEME.text, bg: VISUAL_ARTS_THEME.border },
  { name: "muted on obsidian", fg: VISUAL_ARTS_THEME.muted, bg: VISUAL_ARTS_THEME.bg },
  { name: "muted on surface", fg: VISUAL_ARTS_THEME.muted, bg: VISUAL_ARTS_THEME.surface },
  { name: "muted on border fill", fg: VISUAL_ARTS_THEME.muted, bg: VISUAL_ARTS_THEME.border },
  { name: "gold on obsidian", fg: VISUAL_ARTS_THEME.gold, bg: VISUAL_ARTS_THEME.bg },
  { name: "gold on surface", fg: VISUAL_ARTS_THEME.gold, bg: VISUAL_ARTS_THEME.surface },
  { name: "bright gold on obsidian", fg: VISUAL_ARTS_THEME.goldBright, bg: VISUAL_ARTS_THEME.bg },
  { name: "bright gold on surface", fg: VISUAL_ARTS_THEME.goldBright, bg: VISUAL_ARTS_THEME.surface },
  { name: "ink on gold button", fg: VISUAL_ARTS_THEME.ink, bg: VISUAL_ARTS_THEME.gold },
  { name: "ink on bright gold", fg: VISUAL_ARTS_THEME.ink, bg: VISUAL_ARTS_THEME.goldBright },
];
