import type { Session, SupabaseClient, User } from "@supabase/supabase-js";

type Feature = "ask";
const claims = { ask: "nova_ai_eligible" } as const;

export const REGISTRATION_PAUSED = "New account registration is paused.";

// Online tutoring stays off until an admin sets app_metadata.nova_ai_eligible
// to boolean true. Signup does not write that claim. user_metadata is
// client-writable and cannot grant it. A missing claim is not eligible.
// Consent is a second step and is still required after this flag is on.
export function isEligible(user: User | null | undefined, feature: Feature): boolean {
  return Boolean(user?.id && !user.is_anonymous && user.app_metadata?.[claims[feature]] === true);
}

// A resumed or locally cached session may be stale. Ask verifies its own current
// eligibility and consent separately. Check the current account before starting
// a purchase; browsing the catalog does not require account verification.
export async function verifyShopSession(auth: SupabaseClient["auth"], owner: string): Promise<Session> {
  const { data: { session }, error } = await auth.getSession();
  if (error || !owner || session?.user.id !== owner || session.user.is_anonymous || !session.access_token) {
    throw new Error("Sign in to your Nova account to make a Shop purchase.");
  }

  const result = await auth.getUser(session.access_token);
  if (result.error || result.data.user?.id !== owner || result.data.user.is_anonymous) {
    throw new Error("Could not verify your signed-in Nova account.");
  }
  const latest = await auth.getSession();
  if (latest.error || latest.data.session?.access_token !== session.access_token ||
      latest.data.session.user.id !== owner || latest.data.session.user.is_anonymous) {
    throw new Error("Could not verify your signed-in Nova account.");
  }
  return session;
}
