import { Platform } from "react-native";
import { createStoreSession, getStoreKit } from "../commerce/storeKit";
import { NIGHT_STUDIO_PRODUCT_IDS, planByProductId } from "./pricing";
import { highestPaidTier, type NightStudioPaidTier } from "./demoStorage";
import { normalizeStorefrontCountry } from "./storefront";

export type NightStudioStoreProduct = {
  id: string;
  title: string;
  priceLabel: string | null;
};

function productIdOf(product: { id?: string; productId?: string } | null | undefined): string {
  return String(product?.id || product?.productId || "").trim();
}

export async function readStorefrontCountry(): Promise<string | null> {
  if (Platform.OS !== "ios") return null;
  let country: string | null = null;
  const session = createStoreSession(() => {}, () => {});
  try {
    if (!(await session.open())) return null;
    const store = getStoreKit() as {
      getStorefront?: () => Promise<unknown>;
      getStorefrontIOS?: () => Promise<unknown>;
    };
    const raw = typeof store.getStorefront === "function"
      ? await store.getStorefront()
      : typeof store.getStorefrontIOS === "function"
        ? await store.getStorefrontIOS()
        : null;
    if (typeof raw === "string") country = normalizeStorefrontCountry(raw);
    else if (raw && typeof raw === "object") {
      const record = raw as { countryCode?: unknown; country?: unknown; id?: unknown };
      country = normalizeStorefrontCountry(record.countryCode ?? record.country ?? record.id);
    }
  } catch {
    country = null;
  } finally {
    session.dispose();
  }
  return country;
}

export async function fetchNightStudioProducts(): Promise<NightStudioStoreProduct[]> {
  if (Platform.OS !== "ios") return [];
  const session = createStoreSession(() => {}, () => {});
  try {
    if (!(await session.open())) return [];
    const products = await getStoreKit().fetchProducts({
      skus: [...NIGHT_STUDIO_PRODUCT_IDS],
      type: "subs",
    });
    if (!Array.isArray(products)) return [];
    return products.flatMap((product: { id?: string; productId?: string; title?: string; displayPrice?: string; localizedPrice?: string }) => {
      const id = productIdOf(product);
      if (!planByProductId(id)) return [];
      return [{
        id,
        title: String(product?.title || planByProductId(id)?.name || id),
        priceLabel: product?.displayPrice || product?.localizedPrice || null,
      }];
    });
  } catch {
    return [];
  } finally {
    session.dispose();
  }
}

export async function purchaseNightStudioPlan(productId: string, appAccountToken: string | null): Promise<"started" | "unavailable"> {
  const plan = planByProductId(productId);
  if (!plan) throw new Error("That Night Studio plan is not available.");
  if (Platform.OS !== "ios") {
    throw new Error("Night Studio subscriptions are purchased with Apple In-App Purchase on iOS.");
  }
  const session = createStoreSession(() => {}, () => {});
  try {
    if (!(await session.open())) return "unavailable";
    const products = await getStoreKit().fetchProducts({
      skus: [productId],
      type: "subs",
    });
    const available = Array.isArray(products) && products.some((product: { id?: string; productId?: string }) =>
      productIdOf(product) === productId);
    if (!available) return "unavailable";
    await getStoreKit().requestPurchase({
      request: {
        apple: {
          sku: productId,
          ...(appAccountToken ? { appAccountToken } : {}),
        },
        google: { skus: [productId] },
      },
      type: "subs",
    });
    return "started";
  } catch (error) {
    if (error instanceof Error && /not available|unavailable|sku/i.test(error.message)) return "unavailable";
    throw error;
  } finally {
    session.dispose();
  }
}

export function tierFromStorePurchases(
  purchases: Array<{ productId?: string; id?: string }> | null | undefined,
): NightStudioPaidTier | null {
  if (!Array.isArray(purchases)) return null;
  return highestPaidTier(...purchases.map((purchase) => planByProductId(productIdOf(purchase))?.tier));
}

export async function readNightStudioPurchaseTier(): Promise<NightStudioPaidTier | null> {
  if (Platform.OS !== "ios") return null;
  const session = createStoreSession(() => {}, () => {});
  try {
    if (!(await session.open())) return null;
    const purchases = await getStoreKit().getAvailablePurchases();
    return tierFromStorePurchases(purchases);
  } catch {
    return null;
  } finally {
    session.dispose();
  }
}

export async function hasNightStudioPurchase(): Promise<boolean> {
  return (await readNightStudioPurchaseTier()) !== null;
}
