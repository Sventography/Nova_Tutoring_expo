/** Local, opt-in experiment. Never enable in production, EAS or OTA environments. */
export const CREATIVE_ISLAND_ENABLED =
  process.env.EXPO_PUBLIC_CREATIVE_ISLAND === "1" ||
  process.env.EXPO_PUBLIC_CREATIVE_ISLAND === "true";
