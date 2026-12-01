import type { AddressPayload } from "../components/AddressSheet";

type CoinCheckoutOpts = {
  id: string; // sku
  title: string;
  priceCoins: number;
  category: string;
  imageUrl?: string;
  size?: string | null;
  /**
   * Optional user info – backend can use this to attach the order
   * to a profile and email a receipt.
   */
  user?: {
    id?: string;
    username?: string;
    displayName?: string;
    contactEmail?: string | null;
    email?: string | null;
  };
  /**
   * Optional shipping address, from AddressSheet.
   * This lets the backend include full address details in the email.
   */
  address?: AddressPayload | null;
};

/** Physical Nova Coin purchases need a verified debit and fulfillment service. */
export function startCoinCheckout(_options: CoinCheckoutOpts): never {
  throw new Error("Physical merchandise cannot be purchased with Nova Coins.");
}
