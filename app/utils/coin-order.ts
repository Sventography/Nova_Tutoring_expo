export type CoinOrderUser = {
  id?: string;
  displayName?: string;
  username?: string;
  contactEmail?: string | null;
  email?: string | null;
};

export type CoinOrderItem = {
  id?: string;
  sku?: string;
  title?: string;
  category?: string;
  size?: string | null;
  quantity?: number;
};

export async function notifyCoinOrder(_args: {
  coins: number;
  user?: CoinOrderUser | null;
  item?: CoinOrderItem | null;
  sessionId?: string | null;
}) {
  throw new Error("Physical merchandise cannot be purchased with Nova Coins.");
}
