import { Linking, Platform } from "react-native";
import { getStoreKit } from "../commerce/storeKit";
import {
  NIGHT_STUDIO_B2B_ENTRY_ENABLED,
  NIGHT_STUDIO_B2B_URL,
} from "../../app/constants/nightStudioB2B";

export type B2BVariant = "default" | "inquiry";
export type B2BPlacement = "night-studio-home" | "night-studio-paywall";

export const B2B_CONTACT_EMAIL = "contact.novatutoring@gmail.com";

export const B2B_COPY = {
  default: {
    kicker: "INSTITUTIONAL",
    title: "Schools, Studios & Teams (10+ Seats)?",
    link: "View Bulk Licensing & Institutional Pricing →",
    accessibilityLabel:
      "Schools, studios and teams with 10 or more seats: view bulk licensing and institutional pricing. Opens in your browser.",
  },
  inquiry: {
    kicker: "INSTITUTIONAL",
    title: "Schools, Studios & Teams (10+ Seats)?",
    link: "Institutional & School Licensing Inquiry / Bulk Quotes →",
    accessibilityLabel:
      "Schools, studios and teams with 10 or more seats: institutional and school licensing inquiry and bulk quotes. Opens in your browser.",
  },
} as const;

export const B2B_ACCESSIBILITY_HINT = "Opens the Night Studio institutional pricing page.";

export function isHttpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function isUsStorefront(code: string | null | undefined) {
  const normalized = String(code ?? "").trim().toUpperCase();
  return normalized === "US" || normalized === "USA";
}

export function variantForStorefront(platform: string, storefront: string | null | undefined): B2BVariant {
  if (platform !== "ios") return "default";
  return isUsStorefront(storefront) ? "default" : "inquiry";
}

export function buildB2BUrl(base: string, src: B2BPlacement) {
  const url = new URL(base);
  url.searchParams.set("src", src);
  return url.href;
}

export function b2bFallbackMessage(url: string) {
  return `Couldn't open the page. Visit ${url} in your browser, or email ${B2B_CONTACT_EMAIL}.`;
}

export function bannerIsConfigured(
  enabled = NIGHT_STUDIO_B2B_ENTRY_ENABLED,
  url = NIGHT_STUDIO_B2B_URL,
) {
  return enabled && isHttpsUrl(url);
}

async function readIosStorefront() {
  const store = getStoreKit();
  if (typeof store.getStorefront !== "function") {
    throw new Error("storefront unavailable");
  }
  return store.getStorefront();
}

export async function resolveB2BVariant(
  platform: string = Platform.OS,
  readStorefront: () => Promise<string> = readIosStorefront,
): Promise<B2BVariant> {
  if (platform !== "ios") return "default";
  try {
    return variantForStorefront(platform, await readStorefront());
  } catch {
    return "inquiry";
  }
}

export async function openB2BPricing(
  src: B2BPlacement,
  options: {
    baseUrl?: string;
    canOpenURL?: (url: string) => Promise<boolean>;
    openURL?: (url: string) => Promise<unknown>;
  } = {},
) {
  const baseUrl = options.baseUrl ?? NIGHT_STUDIO_B2B_URL;
  if (!isHttpsUrl(baseUrl)) {
    return { ok: false as const, url: baseUrl };
  }
  const url = buildB2BUrl(baseUrl, src);
  const canOpenURL = options.canOpenURL ?? ((href: string) => Linking.canOpenURL(href));
  const openURL = options.openURL ?? ((href: string) => Linking.openURL(href));
  try {
    if (!(await canOpenURL(url))) throw new Error("unsupported");
    await openURL(url);
    return { ok: true as const, url };
  } catch {
    return { ok: false as const, url };
  }
}
