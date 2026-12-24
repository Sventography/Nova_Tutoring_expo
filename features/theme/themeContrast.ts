/** Relative luminance for the opaque sRGB colors used by Nova theme tokens. */
export const CONTRAST_AA = 4.5;

export function parseHex(color: string): [number, number, number] | null {
  const raw = color.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return null;
  return [parseInt(raw.slice(0, 2), 16), parseInt(raw.slice(2, 4), 16), parseInt(raw.slice(4, 6), 16)];
}

export function relativeLuminance(color: string): number | null {
  const rgb = parseHex(color);
  if (!rgb) return null;
  const channels = rgb.map(value => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground), b = relativeLuminance(background);
  if (a === null || b === null) return 0;
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// Keep Nova's navy ink where it is readable. A theme's light/dark label does
// not determine whether its accent fill needs white or dark button text.
export function onAccentColor(background: string): string {
  if (contrastRatio("#071018", background) >= CONTRAST_AA) return "#071018";
  if (contrastRatio("#FFFFFF", background) >= CONTRAST_AA) return "#FFFFFF";
  return "#000000";
}
