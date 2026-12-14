export type Size =
  | "XS"
  | "S"
  | "M"
  | "L"
  | "XL"
  | "2XL"
  | "3XL"
  | "4XL"
  | "5XL"
  | "One size";

/**
 * Clothing sizes keyed by Shop SKU. Labels match the Printful catalog
 * size for the product chosen in
 * supabase/seeds/merch_printful_variants.template.json.
 * nova_create_merch_checkout_order stores the picked label on the order.
 * Stripe prod_* ids stay as a fallback for older callers that still pass
 * a product id.
 */
const SIZES_BY_SKU: Record<string, Size[]> = {
  tee_nova_glow: ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"],
  hoodie_nova: ["S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"],
  beanie_nova: ["One size"],
  pajamas: ["XS", "S", "M", "L", "XL", "2XL"],
  pajama_bottoms: ["XS", "S", "M", "L", "XL", "2XL"],
  sweat_bottoms: ["S", "M", "L", "XL", "2XL", "3XL"],
  hat: ["One size"],
};

const SIZES_BY_STRIPE_PRODUCT: Record<string, Size[]> = {
  prod_TFcJPHAdrXTh0g: SIZES_BY_SKU.tee_nova_glow,
  prod_TEIbGbdViXLjnW: SIZES_BY_SKU.hoodie_nova,
  prod_TFcQwzMyW4yv64: SIZES_BY_SKU.pajamas,
  prod_TEIeuYnCTjKtqU: SIZES_BY_SKU.sweat_bottoms,
  prod_TEIgC6JmU2ALTh: SIZES_BY_SKU.pajamas,
  prod_TEIZRXrtjvfBo9: SIZES_BY_SKU.beanie_nova,
  prod_TEIl17OQhITvGP: SIZES_BY_SKU.hat,
};

export const CLOTHING_SKUS = Object.keys(SIZES_BY_SKU);

export function getSizesFor(productId: string): Size[] {
  return SIZES_BY_SKU[productId] ?? SIZES_BY_STRIPE_PRODUCT[productId] ?? [];
}
