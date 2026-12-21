import { URL } from "react-native-url-polyfill";
import { supabase } from "../../app/lib/supabase";
import type { DemoStatusPayload } from "./demoTimer";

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

function asPayload(value: unknown): DemoStatusPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  return {
    elapsedSeconds: typeof record.elapsed_seconds === "number" ? record.elapsed_seconds
      : typeof record.elapsedSeconds === "number" ? record.elapsedSeconds : undefined,
    remainingSeconds: typeof record.remaining_seconds === "number" ? record.remaining_seconds
      : typeof record.remainingSeconds === "number" ? record.remainingSeconds : undefined,
    started: record.started === true,
    expired: record.expired === true,
    subscribed: record.subscribed === true,
  };
}

async function authorizedFetch(path: string, init: RequestInit): Promise<DemoStatusPayload | null> {
  const origin = backendOrigin();
  if (!origin) return null;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token || data.session?.user?.is_anonymous) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const result = await fetch(origin + path, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
        ...(init.headers || {}),
      },
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    });
    if (!result.ok) return null;
    return asPayload(await result.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchDemoStatus(): Promise<DemoStatusPayload | null> {
  return authorizedFetch("/api/night-studio/demo/status", { method: "GET" });
}

export async function sendDemoHeartbeat(body: {
  elapsedSeconds: number;
  started: boolean;
  installId: string;
}): Promise<DemoStatusPayload | null> {
  return authorizedFetch("/api/night-studio/demo/heartbeat", {
    method: "POST",
    body: JSON.stringify({
      elapsed_seconds: body.elapsedSeconds,
      started: body.started,
      install_id: body.installId,
    }),
  });
}
