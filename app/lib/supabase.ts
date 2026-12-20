// app/lib/supabase.ts

import "react-native-url-polyfill/auto";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import Constants from "expo-constants";
import { createClient } from "@supabase/supabase-js";

const extra =
  (Constants.expoConfig?.extra as
    | Record<string, any>
    | undefined) ??
  ((Constants as any).manifest2?.extra as
    | Record<string, any>
    | undefined) ??
  ((Constants as any).manifest?.extra as
    | Record<string, any>
    | undefined) ??
  {};

export const SUPABASE_URL = String(
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
    extra.EXPO_PUBLIC_SUPABASE_URL ||
    ""
).trim();

const SUPABASE_ANON_KEY = String(
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
    extra.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
    ""
).trim();

const SUPABASE_STORAGE_KEY =
  "nova.supabase.auth.v3";

function hasValidAccountUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return (url.protocol === "https:" || (url.protocol === "http:" && loopback)) &&
      !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

export const isSupabaseConfigured =
  Boolean(SUPABASE_ANON_KEY) && hasValidAccountUrl(SUPABASE_URL);

// Keep the SDK response contract for callers while preventing any HTTP
// request or saved-session refresh with missing or malformed configuration.
const unavailableFetch: typeof fetch = async () =>
  new Response(JSON.stringify({ message: "The account service is unavailable in this build." }), {
    status: 503,
    headers: { "Content-Type": "application/json" },
  });

// Expo Router also renders the web app in Node, where browser window and
// localStorage do not exist. Native platforms still use AsyncStorage as before.
// On the browser, the same storageKey continues to persist existing sessions.
// Do not access AsyncStorage from the Node/server-side rendering process.
const isWebServerRender = () =>
  Platform.OS === "web" &&
  typeof (globalThis as { window?: unknown }).window === "undefined";

const authStorage = {
  getItem: (key: string): Promise<string | null> =>
    isWebServerRender()
      ? Promise.resolve(null)
      : AsyncStorage.getItem(key),
  setItem: (key: string, value: string): Promise<void> =>
    isWebServerRender()
      ? Promise.resolve()
      : AsyncStorage.setItem(key, value),
  removeItem: (key: string): Promise<void> =>
    isWebServerRender()
      ? Promise.resolve()
      : AsyncStorage.removeItem(key),
};

export const supabase = createClient(
  isSupabaseConfigured ? SUPABASE_URL : "https://supabase.invalid",
  isSupabaseConfigured ? SUPABASE_ANON_KEY : "public-anon-key-unavailable",
  {
    global: isSupabaseConfigured ? {} : { fetch: unavailableFetch },
    auth: {
      storage: isSupabaseConfigured ? authStorage : undefined,
      storageKey: isSupabaseConfigured ? SUPABASE_STORAGE_KEY : "nova.supabase.unavailable",
      autoRefreshToken: isSupabaseConfigured,
      persistSession: isSupabaseConfigured,
      detectSessionInUrl: false,
      flowType: "implicit",
    },
  }
);

// Do not replace the app session while confirming the account holder’s password.
export async function verifyAccountPassword(email: string, password: string) {
  if (!isSupabaseConfigured || !email || !password) throw Error("Enter the account email and password.");
  const temporary = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { storageKey: "nova.parent.verify", autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data, error } = await temporary.auth.signInWithPassword({ email, password });
  if (data.session) await temporary.auth.signOut({ scope: "local" }).catch(() => undefined);
  return { data: { user: data.user }, error };
}
