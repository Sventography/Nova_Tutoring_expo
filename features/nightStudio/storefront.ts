import type { NightStudioTierId } from "./pricing";

export const WEB_SAVINGS: Record<NightStudioTierId, number> = {
  standard: 5,
  premium: 8,
  pro: 10,
};

export function normalizeStorefrontCountry(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const country = value.trim().toUpperCase();
  return country || null;
}

export function isUsStorefront(country: unknown): boolean {
  const normalized = normalizeStorefrontCountry(country);
  return normalized === "US" || normalized === "USA";
}

export function shouldShowWebCheckout(country: unknown): boolean {
  return isUsStorefront(country);
}

export function webSavingsPercent(tier: NightStudioTierId): number {
  return WEB_SAVINGS[tier];
}

export function webSavingsCopy(): string {
  return "Save more by subscribing on our website — Save 5% on Standard, 8% on Premium, and 10% on Pro.";
}

export function b2bBannerCopy(country: unknown): { title: string; action: string } {
  if (isUsStorefront(country)) {
    return {
      title: "Schools, Studios & Teams",
      action: "See institutional pricing →",
    };
  }
  return {
    title: "Institutional & School Licensing Inquiry",
    action: "Bulk Quotes →",
  };
}
