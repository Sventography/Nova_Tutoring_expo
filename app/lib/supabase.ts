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

if (__DEV__) {
  console.log("[SUPABASE CONFIG]", {
    url: SUPABASE_URL,
    hasAnonKey: Boolean(
      SUPABASE_ANON_KEY
    ),
    storageKey: SUPABASE_STORAGE_KEY,
    hasExpoExtraUrl: Boolean(
      extra.EXPO_PUBLIC_SUPABASE_URL
    ),
    hasExpoExtraAnonKey: Boolean(
      extra.EXPO_PUBLIC_SUPABASE_ANON_KEY
    ),
    hasProcessUrl: Boolean(
      process.env.EXPO_PUBLIC_SUPABASE_URL
    ),
    hasProcessAnonKey: Boolean(
      process.env
        .EXPO_PUBLIC_SUPABASE_ANON_KEY
    ),
  });
}

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL && SUPABASE_ANON_KEY
);

if (!isSupabaseConfigured) {
  console.error(
    "[SUPABASE] Missing configuration",
    {
      hasUrl: Boolean(SUPABASE_URL),
      hasAnonKey: Boolean(
        SUPABASE_ANON_KEY
      ),
    }
  );
}

// If this build has no account credentials, still create a client so the
// web bundle and static renderer can load. Import-time throws were blanking
// the page before account screens could show an outage message. Requests
// fail against an invalid host instead of crashing the app.
const CLIENT_URL =
  SUPABASE_URL || "https://supabase.invalid";
const CLIENT_KEY =
  SUPABASE_ANON_KEY || "public-anon-key-unavailable";

const supabaseFetch: typeof fetch =
  async (input: any, init?: any) => {
    if (!__DEV__) {
      return fetch(input, init);
    }

    const url =
      typeof input === "string"
        ? input
        : input?.url
        ? input.url
        : String(input);

    console.log(
      "[SUPABASE FETCH START]",
      url
    );

    try {
      const response = await fetch(
        input,
        init
      );

      console.log(
        "[SUPABASE FETCH OK]",
        url,
        response.status
      );

      return response;
    } catch (error: any) {
      console.log(
        "[SUPABASE FETCH FAILED]",
        url,
        error?.message || error
      );
      throw error;
    }
  };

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
  CLIENT_URL,
  CLIENT_KEY,
  {
    global: {
      fetch: supabaseFetch,
    },
    auth: {
      storage: authStorage,
      storageKey:
        SUPABASE_STORAGE_KEY,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: "implicit",
    },
  }
);