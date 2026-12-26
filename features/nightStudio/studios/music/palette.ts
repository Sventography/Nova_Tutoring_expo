/** Signature Night Studio Black & Gold palette for Wave 1 music studios. */

export const NIGHT_GOLD = {
  obsidian: "#09090B",
  elevated: "#141418",
  border: "#1F1F26",
  gold: "#D4AF37",
  goldBright: "#F5D77F",
  ivory: "#F8F7F4",
  secondary: "#B8B3A6",
  ink: "#09090B",
  lock: "#F5D77F",
  miss: "#F0C9A0",
} as const;

export type NightGoldPalette = typeof NIGHT_GOLD;

function channel(hex: string, index: number): number {
  return parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
}

function linearize(value: number): number {
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const r = linearize(channel(hex, 0));
  const g = linearize(channel(hex, 1));
  const b = linearize(channel(hex, 2));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Text/surface pairs used by the music studios. Every pair must clear WCAG AA 4.5:1. */
export const NIGHT_GOLD_TEXT_PAIRS: ReadonlyArray<{
  name: string;
  foreground: string;
  background: string;
}> = [
  { name: "ivory on obsidian", foreground: NIGHT_GOLD.ivory, background: NIGHT_GOLD.obsidian },
  { name: "ivory on elevated", foreground: NIGHT_GOLD.ivory, background: NIGHT_GOLD.elevated },
  { name: "ivory on border", foreground: NIGHT_GOLD.ivory, background: NIGHT_GOLD.border },
  { name: "secondary on obsidian", foreground: NIGHT_GOLD.secondary, background: NIGHT_GOLD.obsidian },
  { name: "secondary on elevated", foreground: NIGHT_GOLD.secondary, background: NIGHT_GOLD.elevated },
  { name: "gold on obsidian", foreground: NIGHT_GOLD.gold, background: NIGHT_GOLD.obsidian },
  { name: "gold on elevated", foreground: NIGHT_GOLD.gold, background: NIGHT_GOLD.elevated },
  { name: "bright gold on obsidian", foreground: NIGHT_GOLD.goldBright, background: NIGHT_GOLD.obsidian },
  { name: "bright gold on elevated", foreground: NIGHT_GOLD.goldBright, background: NIGHT_GOLD.elevated },
  { name: "ink on gold", foreground: NIGHT_GOLD.ink, background: NIGHT_GOLD.gold },
  { name: "ink on bright gold", foreground: NIGHT_GOLD.ink, background: NIGHT_GOLD.goldBright },
  { name: "miss on elevated", foreground: NIGHT_GOLD.miss, background: NIGHT_GOLD.elevated },
];

export function palettePassesWcagAa(minRatio = 4.5): boolean {
  return NIGHT_GOLD_TEXT_PAIRS.every((pair) => contrastRatio(pair.foreground, pair.background) >= minRatio);
}
