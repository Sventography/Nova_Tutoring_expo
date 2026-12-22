/** Fixed Night Studio Black & Gold palette. Independent of shop themes. */

export const NIGHT_STUDIO_THEME = {
  bg: "#070709",
  surface: "#0E0F14",
  card: "#161820",
  border: "rgba(212,175,55,0.28)",
  hairline: "rgba(243,211,122,0.18)",
  gold: "#D4AF37",
  champagne: "#F3D37A",
  text: "#F7F1DE",
  muted: "#C8C2B0",
  ink: "#070709",
  danger: "#F0C9A0",
} as const;

export type NightStudioTheme = typeof NIGHT_STUDIO_THEME;
