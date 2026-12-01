import { startCheckout } from "./checkout";

export async function buyWithUSD(sku: string) {
  return startCheckout({ sku });
}
