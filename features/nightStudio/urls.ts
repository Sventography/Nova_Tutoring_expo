import { URL } from "react-native-url-polyfill";

export const DEFAULT_NIGHT_STUDIO_WEB_PRICING_URL =
  "https://nova-tutoring-expo-3.vercel.app/night-studio/pricing";

export const DEFAULT_NIGHT_STUDIO_B2B_URL =
  "https://nova-tutoring-expo-3.vercel.app/night-studio/institutional";

function cleanHttpsUrl(value: string | undefined, fallback: string): string {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return fallback;
    return url.toString().replace(/\/$/, "");
  } catch {
    return fallback;
  }
}

export function nightStudioWebPricingUrl(
  env: Record<string, string | undefined> = process.env as Record<string, string | undefined>,
): string {
  return cleanHttpsUrl(env.EXPO_PUBLIC_NIGHT_STUDIO_WEB_PRICING_URL, DEFAULT_NIGHT_STUDIO_WEB_PRICING_URL);
}

export function nightStudioB2bUrl(
  env: Record<string, string | undefined> = process.env as Record<string, string | undefined>,
): string {
  return cleanHttpsUrl(env.EXPO_PUBLIC_NIGHT_STUDIO_B2B_URL, DEFAULT_NIGHT_STUDIO_B2B_URL);
}
