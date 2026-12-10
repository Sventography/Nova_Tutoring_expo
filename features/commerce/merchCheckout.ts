import AsyncStorage from "@react-native-async-storage/async-storage";
import { URL } from "react-native-url-polyfill";
import { verifyShopSession } from "../privacy/eligibility";
import { supabase } from "../../app/lib/supabase";
import { STAGING_CHECKOUT_CLOSED } from "./staging";

const BACKEND = "https://nove-tutoring-backend.onrender.com";
const CONFIGURED_BACKEND = (process.env.EXPO_PUBLIC_BACKEND_URL || BACKEND).trim().replace(/\/+$/, "");
export const MERCH_CHECKOUT_UNAVAILABLE = "Physical merchandise checkout is currently unavailable.";
const CLOSED = MERCH_CHECKOUT_UNAVAILABLE;
const SIGN_IN = "Sign in to your Nova account before ordering merchandise.";
const UNCERTAIN = "The payment handoff could not be confirmed. Check your receipt before trying again in 40 minutes.";
// The server expires its Stripe session after 35 minutes. A lost response
// can mean an order exists without a known ID for the order-status route.
const RETRY_DELAY_MS = 40 * 60 * 1000;
const starting = new Set<string>();

export type MerchSelection = { owner: string; sku: string; size?: string };
type Shipping = {
  name: string; address1: string; address2?: string; city?: string; state?: string; zip?: string;
};

function checkoutBase() {
  if (STAGING_CHECKOUT_CLOSED) throw new Error(CLOSED);
  // The build's trusted backend owns token verification and price calculation.
  // Use it for both readiness and checkout, including isolated test services.
  // Never send a bearer token to credentials embedded in a URL or an HTTP host.
  try {
    const url = new URL(CONFIGURED_BACKEND);
    const loopback = url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((!loopback && url.protocol !== "https:") || !url.hostname ||
      url.username || url.password || url.search || url.hash ||
      (url.pathname !== "" && url.pathname !== "/")) throw new Error();
    return url.origin;
  } catch {
    throw new Error(CLOSED);
  }
}

async function tokenFor(owner: string) {
  return (await verifyShopSession(supabase.auth, owner)).access_token;
}

const holdKey = (owner: string) => `@nova/merchStartUntil.v1:${owner}`;

async function checkHold(owner: string) {
  const hold = await AsyncStorage.getItem(holdKey(owner));
  if (hold !== null && (!Number.isFinite(Number(hold)) || Number(hold) > Date.now())) {
    throw new Error(UNCERTAIN);
  }
}

async function readMerch(path: string, request: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(checkoutBase() + path, {
      ...request, cache: "no-store", redirect: "error", credentials: "omit", signal: controller.signal,
    });
    return { ok: response.ok, value: await response.json() };
  } finally {
    clearTimeout(timeout);
  }
}

export async function merchAppCheckoutEnabled(): Promise<boolean | null> {
  try {
    checkoutBase();
  } catch {
    return null;
  }
  try {
    const { ok, value } = await readMerch("/api/merch/config");
    if (!ok || value?.ok !== true || typeof value.app_checkout_enabled !== "boolean") return null;
    return value.app_checkout_enabled;
  } catch {
    return null;
  }
}

export async function checkMerchAvailability(owner: string) {
  checkoutBase();
  if (!owner) throw new Error(SIGN_IN);
  await tokenFor(owner);
  await checkHold(owner);
  const { ok, value: config } = await readMerch("/api/merch/config").catch(() => {
    throw new Error(CLOSED);
  });
  const ready = config?.configured;
  if (!ok || config?.ok !== true || config.app_checkout_enabled !== true ||
    !["registered", "checkout_enabled", "stripe", "supabase", "webhook_secret", "notifications"]
      .every(flag => ready?.[flag] === true)) {
    throw new Error(CLOSED);
  }
}

export async function openMerchCheckout(
  selection: MerchSelection, address: Shipping, openUrl: (url: string) => Promise<void>
) {
  checkoutBase();
  const { owner, sku, size } = selection;
  if (!owner || !sku || starting.has(owner)) throw new Error(CLOSED);
  starting.add(owner);
  try {
    await checkHold(owner);
    const token = await tokenFor(owner);
    const shipping = {
      name: address.name?.trim(),
      address1: address.address1?.trim(),
      address2: address.address2?.trim() || undefined,
      city: address.city?.trim(),
      state: address.state?.trim(),
      postalCode: address.zip?.trim(),
      country: "US",
    };
    if (!shipping.name || !shipping.address1 || !shipping.city || !shipping.state || !shipping.postalCode) {
      throw new Error("Enter the recipient and a complete US shipping address.");
    }
    const key = holdKey(owner);
    await AsyncStorage.setItem(key, String(Date.now() + RETRY_DELAY_MS));
    let response;
    try {
      response = await readMerch("/api/merch/checkout/start", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ sku, ...(size ? { size } : {}), shipping }),
      });
    } catch {
      throw new Error(UNCERTAIN);
    }
    const result = response.value;
    // These canonical responses are emitted before an order can be created.
    if (!response.ok && result?.ok === false &&
      ["MERCH_CHECKOUT_DISABLED", "MERCH_FULFILLMENT_NOT_CONFIGURED", "STRIPE_NOT_CONFIGURED",
        "AUTH_REQUIRED", "SHOP_INELIGIBLE", "AUTH_UNAVAILABLE", "CUSTOMER_EMAIL_REQUIRED"].includes(result.code)) {
      await AsyncStorage.removeItem(key);
      throw new Error(result.code === "AUTH_REQUIRED" ? SIGN_IN :
        result.code === "CUSTOMER_EMAIL_REQUIRED" ? "A verified account email is required." : CLOSED);
    }
    if (!response.ok || result?.ok !== true || !result.orderId || !result.stripeSessionId ||
      typeof result.checkoutUrl !== "string") throw new Error(UNCERTAIN);
    try {
      const url = new URL(result.checkoutUrl);
      if (url.origin !== "https://checkout.stripe.com" || url.username || url.password ||
          !url.pathname.startsWith("/c/pay/")) throw new Error();
      await tokenFor(owner);
      await openUrl(url.toString());
    } catch {
      throw new Error(UNCERTAIN);
    }
    await AsyncStorage.removeItem(key);
  } finally {
    starting.delete(owner);
  }
}
