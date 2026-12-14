import { URL } from "react-native-url-polyfill";
import { supabase } from "../lib/supabase";

export type CompanionServerResult = {
  status: string;
  points?: number;
  level?: number;
  awarded?: number;
  tokens?: number;
  hint?: string;
  balance?: number;
  item_id?: string;
};

function backendOrigin(): string {
  const url = new URL(process.env.EXPO_PUBLIC_BACKEND_URL || "https://nove-tutoring-backend.onrender.com");
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !local) || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw Error("Invalid companion backend.");
  }
  return url.origin;
}

async function postCompanion(owner: string, path: string, body: object): Promise<CompanionServerResult> {
  const { data, error } = await supabase.auth.getSession();
  const session = data.session;
  if (error || session?.user.id !== owner || session.user.is_anonymous || !session.access_token) {
    throw Error("Companion session changed.");
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const result = await fetch(backendOrigin() + path, {
      method: "POST",
      body: JSON.stringify(body),
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    });
    if (!result.ok) throw Error("Companion service unavailable.");
    const payload = await result.json();
    if (!payload || typeof payload.status !== "string") throw Error("Companion service unavailable.");
    return payload as CompanionServerResult;
  } finally {
    clearTimeout(timeout);
  }
}

export function recordCompanionBond(owner: string, companionId: string, kind: "tap" | "pet" | "activity") {
  return postCompanion(owner, "/api/companions/bond", { companion_id: companionId, kind });
}

export function claimCompanionHint(owner: string, source: "best_friend" | "legendary_quest") {
  return postCompanion(owner, "/api/companions/hint/claim", { source });
}

export function spendCompanionHint(owner: string, kind: "riddle" | "quest" | "quiz") {
  return postCompanion(owner, "/api/companions/hint/spend", { kind });
}

export function buyCompanionCosmetic(owner: string, itemId: string) {
  return postCompanion(owner, "/api/companions/cosmetic", { item_id: itemId });
}
