import { URL } from "react-native-url-polyfill";
import { supabase } from "../../app/lib/supabase";
import { isActiveNightStudioEntitlement, parseDemoStatusPayload, type DemoStatusPayload } from "./demoTimer";

export type NightStudioEntitlementPayload = {
  status?: string;
  tier?: string;
  sources?: Array<{ active?: boolean }>;
};

function backendOrigin(): string | null {
  try {
    const url = new URL(process.env.EXPO_PUBLIC_BACKEND_URL || "https://nove-tutoring-backend.onrender.com");
    if ((url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) ||
        url.username || url.password || url.search || url.hash || url.pathname !== "/") {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

async function sessionAuth(): Promise<{ token: string | null; signedIn: boolean }> {
  try {
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    const signedIn = Boolean(session?.access_token && session.user && session.user.is_anonymous !== true);
    return { token: signedIn ? session!.access_token : null, signedIn };
  } catch {
    return { token: null, signedIn: false };
  }
}

async function studioFetch(path: string, init: RequestInit, deviceKey: string): Promise<unknown | null> {
  const origin = backendOrigin();
  if (!origin) return null;
  const { token } = await sessionAuth();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...(deviceKey ? { "X-Night-Studio-Device-Key": deviceKey } : {}),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers as Record<string, string> | undefined),
    };
    if (token) headers.Authorization = "Bearer " + token;
    const result = await fetch(origin + path, {
      ...init,
      signal: controller.signal,
      headers,
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    });
    if (!result.ok) return null;
    return await result.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchDemoStatus(deviceKey: string): Promise<DemoStatusPayload | null> {
  const key = String(deviceKey || "").trim();
  if (!key) return null;
  const payload = await studioFetch(
    "/api/night-studio/demo/status?device_key=" + encodeURIComponent(key),
    { method: "GET" },
    key,
  );
  return parseDemoStatusPayload(payload);
}

export async function sendDemoHeartbeat(body: {
  elapsedSeconds: number;
  deviceKey: string;
}): Promise<DemoStatusPayload | null> {
  const key = String(body.deviceKey || "").trim();
  const delta = Math.floor(body.elapsedSeconds);
  if (!key || !Number.isInteger(delta) || delta < 0 || delta > 60) return null;
  const payload = await studioFetch("/api/night-studio/demo/heartbeat", {
    method: "POST",
    body: JSON.stringify({
      elapsed_seconds: delta,
      device_key: key,
    }),
  }, key);
  return parseDemoStatusPayload(payload);
}

export async function fetchNightStudioEntitlement(deviceKey?: string): Promise<NightStudioEntitlementPayload | null> {
  const { signedIn } = await sessionAuth();
  if (!signedIn) return null;
  const key = String(deviceKey || "").trim();
  const path = key
    ? "/api/night-studio/entitlement?device_key=" + encodeURIComponent(key)
    : "/api/night-studio/entitlement";
  const payload = await studioFetch(path, { method: "GET" }, key);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  return payload as NightStudioEntitlementPayload;
}

export function entitlementUnlocksStudio(payload: NightStudioEntitlementPayload | null | undefined): boolean {
  return isActiveNightStudioEntitlement(payload);
}
