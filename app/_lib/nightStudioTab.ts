/** Gold Night Studio tab colors that stay AA on the matching tab bar. */

export const NIGHT_STUDIO_ROUTE = "night-studio";

export const NIGHT_STUDIO_GOLD = {
  darkActive: "#F5C451",
  darkInactive: "#E5B84B",
  lightActive: "#8A5E00",
  lightInactive: "#9A6B00",
} as const;

export type NightStudioTabPalette = {
  active: string;
  inactive: string;
  glow: string;
  highlight: string;
  border: string;
  underline: string;
  bar: string;
};

export function tabBarBackground(isDark: boolean, _lightCard?: string) {
  // Light themes use a white bar so the darker gold pair stays AA.
  return isDark ? "#000000" : "#FFFFFF";
}

export function standardTabColors(isDark: boolean, titleText: string, text: string) {
  if (isDark) {
    return { active: "#00e5ff", inactive: "rgba(0,229,255,0.7)" };
  }
  return { active: titleText, inactive: text };
}

export function nightStudioTabPalette(
  isDark: boolean,
  lightCard: string,
): NightStudioTabPalette {
  if (isDark) {
    return {
      active: NIGHT_STUDIO_GOLD.darkActive,
      inactive: NIGHT_STUDIO_GOLD.darkInactive,
      glow: "rgba(245,196,81,0.55)",
      highlight: "rgba(245,196,81,0.14)",
      border: "rgba(245,196,81,0.62)",
      underline: NIGHT_STUDIO_GOLD.darkActive,
      bar: tabBarBackground(true, lightCard),
    };
  }
  return {
    active: NIGHT_STUDIO_GOLD.lightActive,
    inactive: NIGHT_STUDIO_GOLD.lightInactive,
    glow: "rgba(154,107,0,0.28)",
    highlight: "rgba(154,107,0,0.12)",
    border: "rgba(138,94,0,0.45)",
    underline: NIGHT_STUDIO_GOLD.lightActive,
    bar: tabBarBackground(false, lightCard),
  };
}
