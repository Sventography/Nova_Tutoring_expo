// One-time Apple In-App Purchases for digital Shop items.
// The server flag defaults off. A failed or non-true config response
// leaves purchases blocked. Card checkout is never used for these items.

import { Platform } from "react-native";

import { getStoreKit } from "../../features/commerce/storeKit";
import { supabase } from "../lib/supabase";

const BACKEND_BASE_URL = (
  process.env.EXPO_PUBLIC_BACKEND_URL ||
  "https://nove-tutoring-backend.onrender.com"
).replace(/\/+$/, "");

// Keep this list aligned with server/apple_one_time_purchases.py.
const CONSUMABLE_PRODUCT_IDS = new Set([
  "coins_1000",
  "coins_5000",
]);

const ONE_TIME_PRODUCT_IDS = new Set([
  "coins_1000",
  "coins_5000",
  "cursor_glow",
  "cursor_orb",
  "cursor_star_trail",
  "theme_neon",
  "theme_starry",
  "theme_pink",
  "theme_dark",
  "theme_mint",
  "theme_glitter",
  "theme_black_gold",
  "theme_crimson_dream",
  "theme_emerald_wave",
  "theme_neon_purple",
  "theme_silver_frost",
  "ask_memory_tier1",
  "ask_memory_tier2",
  "ask_memory_tier3",
  "ask_memory_tier4",
  "ask_personality_calm_focus",
  "ask_personality_coach",
  "ask_personality_playful",
  "ask_personality_storyteller",
  "companion_mecha_owl",
  "companion_chrono_fox",
  "companion_celestra",
  "companion_axolotl_oracle",
  "companion_astral_nova",
  "companion_aetherwyrm",
  "companion_nova_bunny_1",
  "companion_balloons",
  "companion_hearts",
  "companion_sleepy_moon",
  "companion_star_blow",
  "companion_star_explode",
  "companion_star_throw",
  "companion_party_3d",
  "companion_party_3d_2",
  "companion_coins_rain",
  "companion_reading_buddy",
  "bundle_neon",
]);

const RETRY_DELAYS_MS = [0, 1000, 2000, 4000, 8000] as const;

export function isOneTimeAppleProductId(
  value: string | null | undefined
): boolean {
  const productId = String(value || "").trim();
  return !!productId && ONE_TIME_PRODUCT_IDS.has(productId);
}

export function isConsumableOneTimeProduct(
  value: string | null | undefined
): boolean {
  return CONSUMABLE_PRODUCT_IDS.has(String(value || "").trim());
}

export function oneTimePurchasesEnabled(payload: unknown): boolean {
  return (
    !!payload &&
    typeof payload === "object" &&
    (payload as { enabled?: unknown }).enabled === true
  );
}

export async function fetchOneTimePurchasesEnabled(): Promise<boolean> {
  try {
    const response = await fetch(
      `${BACKEND_BASE_URL}/api/apple-purchases/config`
    );
    if (!response.ok) return false;
    const payload = await response.json();
    return oneTimePurchasesEnabled(payload);
  } catch {
    return false;
  }
}

export async function requestOneTimeApplePurchase({
  productId,
  appAccountToken,
}: {
  productId: string;
  appAccountToken: string;
}) {
  const sku = String(productId || "").trim();
  const accountToken = String(appAccountToken || "").trim();

  if (!isOneTimeAppleProductId(sku) || sku === "bundle_neon") {
    throw new Error("This digital item is not available for purchase.");
  }
  if (!accountToken) {
    throw new Error("Sign in to your Nova account before buying.");
  }
  if (Platform.OS !== "ios") {
    throw new Error(
      "Coin packs, themes, cursors, and other digital items are purchased with Apple In-App Purchase on iOS."
    );
  }

  const products = await getStoreKit().fetchProducts({
    skus: [sku],
    type: "in-app",
  });
  const available = Array.isArray(products)
    ? products.some((product: any) => {
        const id = String(product?.id || product?.productId || "").trim();
        return id === sku;
      })
    : false;
  if (!available) {
    throw new Error(
      "This item is not available in the App Store yet."
    );
  }

  await getStoreKit().requestPurchase({
    request: {
      apple: {
        sku,
        appAccountToken: accountToken,
      },
      google: {
        skus: [sku],
      },
    },
    type: "in-app",
  });
}

function purchaseError(message: string, permanent = false) {
  const error: any = new Error(message);
  error.permanent = permanent;
  return error;
}

function wait(milliseconds: number) {
  if (milliseconds <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

export async function verifyOneTimeApplePurchaseOnServer({
  purchase,
  expectedProductId,
  restore,
}: {
  purchase: any;
  expectedProductId: string;
  restore: boolean;
}): Promise<any> {
  if (Platform.OS !== "ios") {
    throw new Error("Apple purchase verification is only available on iOS.");
  }

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();
  if (sessionError) {
    throw new Error("Nova could not read your signed-in session.");
  }
  const accessToken = sessionData.session?.access_token || "";
  if (!accessToken) {
    throw new Error("Sign in to your Nova account before verifying this purchase.");
  }

  const transactionId = String(
    purchase?.transactionId || purchase?.id || ""
  ).trim();
  const productId = String(
    expectedProductId || purchase?.productId || ""
  ).trim();
  if (!transactionId) {
    throw new Error(
      "Apple completed the purchase, but Nova did not receive a transaction identifier."
    );
  }
  if (!isOneTimeAppleProductId(productId)) {
    throw purchaseError("Apple returned an unrecognized digital item.", true);
  }
  const purchasedProductId = String(purchase?.productId || "").trim();
  if (purchasedProductId && purchasedProductId !== productId) {
    throw purchaseError("The Apple purchase did not match the selected item.", true);
  }

  const path = restore
    ? "/api/apple-purchases/restore"
    : "/api/apple-purchases/verify";
  let lastDetail = "";

  for (let attempt = 0; attempt < RETRY_DELAYS_MS.length; attempt += 1) {
    const delay = RETRY_DELAYS_MS[attempt];
    if (delay > 0) await wait(delay);

    let response: Response;
    try {
      response = await fetch(`${BACKEND_BASE_URL}${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          transaction_id: transactionId,
          product_id: productId,
          environment: purchase?.environmentIOS || null,
        }),
      });
    } catch (networkError: any) {
      lastDetail = String(networkError?.message || networkError || "Network error");
      if (attempt < RETRY_DELAYS_MS.length - 1) continue;
      throw new Error(
        "Apple completed the purchase, but Nova could not reach the server to verify it. You do not need to buy it again."
      );
    }

    const raw = await response.text();
    let payload: any = null;
    try {
      payload = raw ? JSON.parse(raw) : null;
    } catch {
      payload = null;
    }

    if (response.ok && payload?.ok && payload?.verified) {
      return payload;
    }

    const message = String(
      payload?.error ||
        raw ||
        "Nova could not verify this Apple purchase."
    );
    const transient =
      response.status === 404 ||
      response.status === 429 ||
      response.status >= 500;
    if (!transient) {
      const error = purchaseError(message, payload?.permanent === true);
      error.revoked = response.status === 409 && payload?.status === "revoked";
      throw error;
    }
    lastDetail = message;
    if (attempt === RETRY_DELAYS_MS.length - 1) {
      throw new Error(
        "Apple completed the purchase, but Nova is still waiting for confirmation. You do not need to buy it again."
      );
    }
  }

  throw new Error(lastDetail || "Nova could not verify this Apple purchase.");
}
