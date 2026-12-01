import type { Session, SupabaseClient, User } from "@supabase/supabase-js";

type Feature = "ask" | "shop";
const claims = { ask: "nova_ai_eligible", shop: "nova_shop_eligible" } as const;

export const REGISTRATION_PAUSED = "New account registration is paused.";
export const SHOP_RESTRICTED = "The Shop is available only to eligible accounts.";

export function isEligible(user: User | null | undefined, feature: Feature): boolean {
  return Boolean(user?.id && !user.is_anonymous && user.app_metadata?.[claims[feature]] === true);
}

// A resumed or locally cached session may be stale. Ask verifies its own current
// eligibility and consent on the server. Shop also precedes native payment UI,
// so resolve the account on the auth server before opening or spending in Shop.
export async function verifyShopSession(auth: SupabaseClient["auth"], owner: string): Promise<Session> {
  const { data: { session }, error } = await auth.getSession();
  if (error || !owner || session?.user.id !== owner || !session.access_token) {
    throw new Error("Sign in to your Nova account to use the Shop.");
  }
  if (!isEligible(session.user, "shop")) throw new Error(SHOP_RESTRICTED);

  const result = await auth.getUser(session.access_token);
  if (result.error || result.data.user?.id !== owner || !isEligible(result.data.user, "shop")) {
    throw new Error(SHOP_RESTRICTED);
  }
  const latest = await auth.getSession();
  if (latest.error || latest.data.session?.access_token !== session.access_token ||
      latest.data.session.user.id !== owner || !isEligible(latest.data.session.user, "shop")) {
    throw new Error(SHOP_RESTRICTED);
  }
  return session;
}
