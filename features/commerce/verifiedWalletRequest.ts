import { URL } from "react-native-url-polyfill";
import { supabase } from "../../app/lib/supabase";

export async function verifiedWalletRequest(owner: string, operation: "purchase" | "offer" | "night-studio" | "lesson", body: object) {
  const { data, error } = await supabase.auth.getSession();
  const session = data.session;
  if (error || session?.user.id !== owner || session.user.is_anonymous || !session.access_token) {
    throw Error("Wallet session changed.");
  }
  const url = new URL(process.env.EXPO_PUBLIC_BACKEND_URL || "https://nove-tutoring-backend.onrender.com");
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) ||
      url.username || url.password || url.search || url.hash || url.pathname !== "/") throw Error("Invalid wallet backend.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const result = await fetch(url.origin + "/api/wallet/" + operation, {
      method: "POST", body: JSON.stringify(body), signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      credentials: "omit", redirect: "error", cache: "no-store",
    });
    if (!result.ok) throw Error("Wallet confirmation unavailable.");
    return await result.json();
  } finally { clearTimeout(timeout); }
}
