import Constants from "expo-constants";

const extra =
  (Constants.expoConfig?.extra as Record<string, unknown> | undefined) ??
  ((Constants as { manifest2?: { extra?: Record<string, unknown> } }).manifest2?.extra) ??
  ((Constants as { manifest?: { extra?: Record<string, unknown> } }).manifest?.extra) ??
  {};

function read(key: string) {
  return String(process.env[key] ?? extra[key] ?? "").trim();
}

export const DEFAULT_NIGHT_STUDIO_B2B_URL =
  "https://nova-tutoring-expo-3.vercel.app/night-studio/institutional";

const configuredUrl = read("EXPO_PUBLIC_NIGHT_STUDIO_B2B_URL");

// Empty config uses the current Vercel host. A later custom domain is a 1-line env swap.
// Non-https values stay as configured so the banner can hide instead of opening them.
export const NIGHT_STUDIO_B2B_URL = configuredUrl || DEFAULT_NIGHT_STUDIO_B2B_URL;

// Kill switch: default ON. Set EXPO_PUBLIC_NIGHT_STUDIO_B2B_ENTRY_ENABLED=false to hide.
export const NIGHT_STUDIO_B2B_ENTRY_ENABLED =
  read("EXPO_PUBLIC_NIGHT_STUDIO_B2B_ENTRY_ENABLED").toLowerCase() !== "false";
