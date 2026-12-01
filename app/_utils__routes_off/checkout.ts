export type CheckoutPayload = {
  sku?: string;
  priceId?: string;
  productId?: string;
  amount?: number; // cents
  currency?: string; // "usd"
  quantity?: number;
  meta?: Record<string, unknown>;
  success_url?: string;
  cancel_url?: string;
};

export type CheckoutResult =
  | { ok: true; url?: string; sessionId?: string }
  | { ok: false; error: string };

export async function startCheckout(_input: CheckoutPayload): Promise<CheckoutResult> {
  return { ok: false, error: "Use the current Nova Shop." };
}
