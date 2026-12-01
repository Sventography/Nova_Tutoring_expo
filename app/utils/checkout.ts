// Compatibility for old Shop components. Physical checkout requires the
// current Shop's account-bound shipping form and a server-owned catalog SKU.
export type CheckoutPayload = {
  sku?: string; productId?: string; priceId?: string; amount?: number;
  quantity?: number; currency?: string; title?: string; image?: string;
  meta?: Record<string, unknown>; success_url?: string; cancel_url?: string;
  method?: "coins" | "card";
};

export type CheckoutResult =
  | { ok: true; url?: string; sessionId?: string }
  | { ok: false; error: string };

export async function startCheckout(_payload: CheckoutPayload): Promise<CheckoutResult> {
  return { ok: false, error: "Open the Nova Shop to order physical merchandise." };
}
