import { Platform } from "react-native";
import { supabase } from "../lib/supabase";

const DEFAULT_BACKEND = "https://nove-tutoring-backend.onrender.com";

function backendOrigin() {
  const raw = String(process.env.EXPO_PUBLIC_BACKEND_URL || DEFAULT_BACKEND).trim();
  const url = new URL(raw);
  const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !localHttp) || url.username || url.password || url.search || url.hash) {
    throw new Error("Night Studio backend URL is invalid.");
  }
  return url.origin;
}

async function accessToken() {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session?.access_token || session.user.is_anonymous) return null;
  return session.access_token;
}

async function nightStudioFetch(path: string, init: RequestInit = {}) {
  const token = await accessToken();
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(init.body ? { "Content-Type": "application/json" } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(backendOrigin() + path, {
    ...init,
    headers,
    credentials: "omit",
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  return { response, payload, signedIn: Boolean(token) };
}

export async function fetchNightStudioPlans() {
  return nightStudioFetch("/api/night-studio/plans");
}

export async function fetchNightStudioEntitlement() {
  return nightStudioFetch("/api/night-studio/entitlement");
}

export async function startNightStudioCheckout(body: { plan_id?: string; pack_id?: string }) {
  return nightStudioFetch("/api/night-studio/checkout-session", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function startNightStudioPortal() {
  return nightStudioFetch("/api/night-studio/portal-session", { method: "POST", body: "{}" });
}

export function openHostedUrl(url: string) {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.location.assign(url);
    return;
  }
}
